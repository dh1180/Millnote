using System;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Dict = System.Collections.Generic.Dictionary<string,object>;

// Fake transports only. No real accounts, app secrets or network requests.
static class AccessTests {
    static readonly JavaScriptSerializer Json=new JavaScriptSerializer();
    static readonly string Dummy=new string('b',64);
    const string Image="data:image/png;base64,AA==";

    static void Assert(bool ok,string title) {
        if(!ok) throw new Exception(title);
        Console.WriteLine("PASS "+title);
    }

    static void Reject(Action action,string title,bool accessRequired=false) {
        try { action(); }
        catch(ApplicationException ex) {
            Assert(!ex.Message.Contains(Dummy) && !ex.Message.Contains("sensitive") &&
                (ex.Message==DeviceAccess.Required)==accessRequired,title);
            return;
        }
        throw new Exception(title);
    }

    sealed class Mock : HttpMessageHandler {
        public Func<Task<HttpResponseMessage>> Reply;
        public int Count;
        public string Route;
        public Dict Body;
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,CancellationToken ct) {
            if(request.Method!=HttpMethod.Post || request.RequestUri.GetLeftPart(UriPartial.Authority)!=DeviceAccess.Origin
                || request.Headers.Authorization.Scheme!="Bearer" || request.Headers.Authorization.Parameter!=Dummy
                || request.Content.Headers.ContentType.MediaType!="application/json")
                throw new Exception("invalid request");
            Count++;
            Route=request.RequestUri.PathAndQuery;
            string payload=await request.Content.ReadAsStringAsync();
            if(payload.Contains(Dummy)) throw new Exception("unexpected token in body");
            Body=Json.Deserialize<Dict>(payload);
            return await Reply();
        }
    }

    static HttpResponseMessage Response(string text,int status=200) {
        return new HttpResponseMessage((HttpStatusCode)status) {
            Content=new StringContent(text,Encoding.UTF8,"application/json")
        };
    }
    static HttpResponseMessage State(string status) {
        return Response(Json.Serialize(new { status=status,code="012345ABCDEF",
            name=status=="new"?"":"가공 담당",privateField=Dummy }));
    }
    static Dict Read(DeviceAccess a) { return a.Refresh(false,null).GetAwaiter().GetResult(); }

    static void TestResearch(DeviceAccess access,HttpClient ai,Mock calls) {
        const string message="열처리 금액 조사";
        var research=new Dict { {"material","S45C"},{"qty",3},{"length",39},{"width",140},{"height",140},
            {"barDiameter",null},{"tolerance",0.01m},{"ra",1.6} };
        Func<Dict,Dict> send=data=>Router.Send(ai,access,message,true,data).GetAwaiter().GetResult();
        int before=calls.Count;
        Reject(()=>send(research),"research requires approval",true);
        Read(access);
        Reject(()=>Router.ResearchPrice(access,message,null),"null research rejected");
        Reject(()=>send(new Dict()),"all research fields required");
        Reject(()=>send(new Dict(research){{"image",Image}}),"no extra fields");
        var invalid=new Dict(research);
        invalid["qty"]="3";
        Reject(()=>send(invalid),"research quantity must be numeric");
        Assert(calls.Count==before,"invalid research inputs not billed");
        string good=Json.Serialize(new {action="estimate",name="열처리",price=3000,basis="unit",
            reply="단가 예시",source="https://example.org/price",searched=true});
        calls.Reply=()=>Task.FromResult(Response(good));
        var response=send(research);
        var fields=(Dict)calls.Body["research"];
        Assert(calls.Route=="/v3/process" && calls.Body.Count==2 && fields.Count==8 && fields["barDiameter"]==null
            && (string)calls.Body["message"]==message,"research request limited to 8 fields and message");
        Assert(response.Count==7 && (bool)response["searched"] && (int)response["price"]==3000,"estimate accepted");
        Reject(()=>Router.Send(ai,access,message,true).GetAwaiter().GetResult(),"chat rejects estimates");
        calls.Reply=()=>Task.FromResult(Response(good.Replace("https://example.org/price","").Replace("true","false")));
        Assert(!(bool)send(research)["searched"],"unsearched estimate accepted");
        var clarification=Json.Serialize(new {action="clarify",name="",price=(object)null,basis=(object)null,reply="재질 확인"});
        calls.Reply=()=>Task.FromResult(Response(clarification));
        Assert((string)send(research)["action"]=="clarify","research allows clarification");
        foreach(string bad in new[]{Json.Serialize(new {action="add",name="열처리",price=3000,basis="unit",reply="확인"}),
            good.Replace("3000","0"),good.Replace("unit","lot"),good.Replace("단가 예시","abc"),
            good.Replace("https:","http:"),good.Replace("true","\"true\"")}) {
            before=calls.Count;
            calls.Reply=()=>Task.FromResult(Response(bad));
            Reject(()=>send(research),"invalid estimate refused");
            Assert(calls.Count==before+1,"no research replay");
        }
        calls.Reply=()=>{access.Invalidate();return Task.FromResult(Response(good));};
        Reject(()=>send(research),"drop estimate after revocation",true);
    }

    static void TestProcessChat(DeviceAccess access, HttpClient ai, Mock calls) {
        const string message="열처리 \"개당\" 3천 원 추가해줘";
        Func<string,Dict> send=text=>Router.Send(ai,access,text,true).GetAwaiter().GetResult();
        string valid=Json.Serialize(new {action="add",name="열처리",price=3000,basis="unit",reply="확인",extra=Dummy});
        calls.Reply=()=>Task.FromResult(Response(valid));
        Dict item=send(message);
        Assert(calls.Route=="/v3/process" && calls.Body.Count==1 && (string)calls.Body["message"]==message,
            "chat uses approved device and sends message only");
        Assert(item.Count==5 && (int)item["price"]==3000 && !item.ContainsKey("extra"),"only allowed fields returned");
        calls.Reply=()=>Task.FromResult(Response(Json.Serialize(new {action="clarify",name="",price=(object)null,
            basis=(object)null,reply="금액 확인"})));
        var request=send(new string('가',400));
        Assert(request["price"]==null && request["basis"]==null,"unknowns stay null and 400 characters supported");
        calls.Reply=()=>Task.FromResult(Response(valid.Replace("3000","0").Replace("unit","order")));
        Assert((int)send(message)["price"]==0,"exact zero is distinct from unknown");
        int before=calls.Count;
        foreach(string text in new[]{null,"","　 ","\ud800",new string('가',401)})
            Reject(()=>send(text),"invalid chat blocked on device");
        Assert(calls.Count==before,"invalid input never billed");
        foreach(string bad in new[]{valid.Replace("add","delete"),valid.Replace("열처리"," "),
            valid.Replace("열처리",new string('가',33)),valid.Replace("3000","-1"),valid.Replace("3000","1.5"),
            valid.Replace("3000","1000000001"),valid.Replace("3000","\"3\""),valid.Replace("unit","bundle"),
            valid.Replace("확인",new string('가',301)),valid.Replace("extra","error"),"{}","[]"}) {
            calls.Reply=()=>Task.FromResult(Response(bad));
            Reject(()=>send(message),"ignore malformed chat response");
        }
        foreach(int code in new[]{302,400,402,413,415,422,429,502,503,504,403}) {
            before=calls.Count;
            calls.Reply=()=>Task.FromResult(Response("sensitive",code));
            Reject(()=>send(message),"safe chat HTTP error "+code,code==403);
            Assert(calls.Count==before+1 && calls.Route=="/v3/process","no paid chat replay");
        }
        before=calls.Count;
        Reject(()=>send(message),"chat denial clears lease",true);
        Assert(before==calls.Count,"locked chat never sent");
        Read(access);
        calls.Reply=()=>{throw new TaskCanceledException("sensitive");};
        Reject(()=>send(message),"chat timeout");
        calls.Reply=()=>{throw new HttpRequestException("sensitive");};
        Reject(()=>send(message),"chat transport error");
        Assert(calls.Count==before+2,"chat transport errors never retry");
        var delayed=new TaskCompletionSource<HttpResponseMessage>();
        calls.Reply=()=>delayed.Task;
        var waiting=Router.Send(ai,access,message,true);
        access.Invalidate();
        delayed.SetResult(Response(valid));
        Reject(()=>waiting.GetAwaiter().GetResult(),"withhold chat reply after approval revoked",true);
    }

    static void TestIdentity() {
        string root=Path.Combine(Path.GetTempPath(),"millnote-device-"+Guid.NewGuid().ToString("N"));
        string other=Path.Combine(root,"other");
        Directory.CreateDirectory(other);
        try {
            string token=DeviceIdentity.Load(root);
            Assert(Regex.IsMatch(token,@"\A[a-f0-9]{64}\z"),"device bearer format");
            Assert(token==DeviceIdentity.Load(root),"stable identity across restarts");
            Assert(token!=DeviceIdentity.Load(other),"separate installs have distinct identities");
            string file=Path.Combine(root,"device.bin");
            Assert(!Encoding.ASCII.GetString(File.ReadAllBytes(file)).Contains(token),"stored value is protected");
            File.WriteAllText(file,"broken");
            Reject(()=>DeviceIdentity.Load(root),"damaged identity fails closed");
            Assert(File.ReadAllText(file)=="broken","no silent substitution of a damaged identity");
        } finally { Directory.Delete(root,true); }
    }

    static void Main() {
        TestIdentity();
        long now=0;
        var relay=new Mock();
        var calls=new Mock();
        using(var client=new HttpClient(relay))
        using(var drawing=new HttpClient(calls)) {
            var access=new DeviceAccess(Dummy,client,()=>now);
            Reject(access.RequireApproval,"starts locked",true);
            Reject(()=>Router.Send(drawing,access,Image).GetAwaiter().GetResult(),"no drawing while locked",true);
            Assert(calls.Count==0,"denied image never leaves app");

            relay.Reply=()=>Task.FromResult(State("new"));
            var result=Read(access);
            Assert(relay.Route=="/v1/access/status" && relay.Body.Count==0,"status POST has empty object");
            Assert(result.Count==3 && (string)result["status"]=="new" && (string)result["name"]==""
                && (string)result["code"]=="012345ABCDEF","only public access fields returned");

            int prior=relay.Count;
            foreach(string name in new[]{null,"","  ",new string('X',33),"a\0b","a\n","\ta","a\u007fb","a\u202eb","a\u2066b","\ud800","\udfff"})
                Reject(()=>access.Refresh(true,name).GetAwaiter().GetResult(),"reject invalid request name");
            Assert(relay.Count==prior,"invalid name blocked on device");
            relay.Reply=()=>Task.FromResult(State("pending"));
            result=access.Refresh(true,"  가공 담당  ").GetAwaiter().GetResult();
            Assert(relay.Route=="/v1/access/request" && relay.Body.Count==2 &&
                (string)relay.Body["name"]=="가공 담당" && (string)relay.Body["platform"]=="windows",
                "request contains trimmed name and fixed platform");
            Reject(access.RequireApproval,"pending is locked",true);
            string boundary=new string('가',30)+"\ud83d\ude80";
            access.Refresh(true,"\uFEFF "+boundary+"\u3000").GetAwaiter().GetResult();
            Assert((string)relay.Body["name"]==boundary,"allow 32 UTF-16 units and trim Unicode whitespace");

            relay.Reply=()=>Task.FromResult(State("approved"));
            Read(access);
            now=59999;
            access.RequireApproval();
            Assert(true,"approved within lease");
            var restarted=new DeviceAccess(Dummy,client,()=>now);
            Reject(restarted.RequireApproval,"lease never persisted",true);
            now=60000;
            Reject(access.RequireApproval,"expires at 60 seconds",true);
            Read(access);
            now--;
            Reject(access.RequireApproval,"clock rollback fails closed",true);

            foreach(string status in new[]{"new","pending","rejected","revoked"}) {
                relay.Reply=()=>Task.FromResult(State("approved"));
                Read(access);
                relay.Reply=()=>Task.FromResult(State(status));
                Assert((string)Read(access)["status"]==status,"reports "+status);
                Reject(access.RequireApproval,"immediate loss of approval",true);
            }
            foreach(string value in new[]{"{}","null","<html>sensitive</html>",
                "{\"status\":\"approved\",\"code\":\"012345abcdef\",\"name\":\"abc\"}",
                "{\"status\":\"approved\",\"code\":\"012345ABCDEF\",\"name\":null}",
                "{\"status\":\"other\",\"code\":\"012345ABCDEF\",\"name\":\"abc\"}",
                "{\"status\":\"approved\",\"error\":\"sensitive\",\"name\":\"abc\",\"code\":\"012345ABCDEF\"}"}) {
                relay.Reply=()=>Task.FromResult(State("approved"));
                Read(access);
                relay.Reply=()=>Task.FromResult(Response(value));
                Reject(()=>Read(access),"reject malformed status");
                Reject(access.RequireApproval,"invalid reply never extends lease",true);
            }
            foreach(int code in new[]{302,401,403,429,503}) {
                relay.Reply=()=>Task.FromResult(Response("sensitive",code));
                Reject(()=>Read(access),"safe status error "+code,code==401 || code==403);
                Reject(access.RequireApproval,"no approval on HTTP error",true);
            }
            relay.Reply=()=>Task.FromResult(State("approved"));
            Read(access);
            relay.Reply=()=>{throw new TaskCanceledException("sensitive");};
            Reject(()=>Read(access),"safe timeout error");
            Reject(access.RequireApproval,"timeout invalidates prior approval",true);
            relay.Reply=()=>{now+=60000;return Task.FromResult(State("approved"));};
            Reject(()=>Read(access),"reject a response older than the lease",true);
            Reject(access.RequireApproval,"stale response does not unlock",true);
            relay.Reply=()=>{throw new HttpRequestException("sensitive");};
            Reject(()=>Read(access),"safe transport error");

            relay.Reply=()=>Task.FromResult(State("approved"));
            Read(access);
            var delayed=new TaskCompletionSource<HttpResponseMessage>();
            relay.Reply=()=>delayed.Task;
            var poll=access.Refresh(false,null);
            calls.Reply=()=>Task.FromResult(Response("sensitive",403));
            Reject(()=>Router.Send(drawing,access,Image).GetAwaiter().GetResult(),"drawing 403 clears lease",true);
            Assert(calls.Route=="/v3/drawing" && calls.Body.Count==1 && (string)calls.Body["image"]==Image,
                "approved image uses same identity and fixed endpoint");
            delayed.SetResult(State("approved"));
            Reject(()=>poll.GetAwaiter().GetResult(),"old status cannot undo drawing denial",true);
            Reject(access.RequireApproval,"still locked after stale approval",true);

            relay.Reply=()=>Task.FromResult(State("approved"));
            Read(access);
            var waiting=new TaskCompletionSource<HttpResponseMessage>();
            calls.Reply=()=>waiting.Task;
            var analysis=Router.Send(drawing,access,Image);
            relay.Reply=()=>Task.FromResult(State("revoked"));
            Assert((string)Read(access)["status"]=="revoked","poll runs during analysis");
            waiting.SetResult(Response("sensitive"));
            Reject(()=>analysis.GetAwaiter().GetResult(),"withhold result after revocation",true);

            relay.Reply=()=>Task.FromResult(State("approved"));
            Read(access);
            string success=Json.Serialize(new {model=Router.Model,reasoning_effort=Router.ReasoningEffort,
                choices=new[]{new{finish_reason="stop",message=new {content="{\"length\":120}"}}}});
            calls.Reply=()=>Task.FromResult(Response(success));
            var data=Router.Send(drawing,access,Image).GetAwaiter().GetResult();
            Assert((int)data["length"]==120 && calls.Count==3,"reapproved drawing responds once");
            foreach(int code in new[]{302,402,429,502,503,504}) {
                int count=calls.Count;
                calls.Reply=()=>Task.FromResult(Response("sensitive",code));
                Reject(()=>Router.Send(drawing,access,Image).GetAwaiter().GetResult(),"safe paid error "+code);
                Assert(calls.Count==count+1 && calls.Route=="/v3/drawing","no paid retry or fallback on "+code);
                access.RequireApproval();
            }
            int beforeFailure=calls.Count;
            calls.Reply=()=>{throw new TaskCanceledException("sensitive");};
            Reject(()=>Router.Send(drawing,access,Image).GetAwaiter().GetResult(),"paid timeout safely handled");
            calls.Reply=()=>{throw new HttpRequestException("sensitive");};
            Reject(()=>Router.Send(drawing,access,Image).GetAwaiter().GetResult(),"safe paid transport failure");
            Assert(calls.Count==beforeFailure+2,"no paid retry on uncertain transport status");

            var slow=new TaskCompletionSource<HttpResponseMessage>();
            calls.Reply=()=>slow.Task;
            var paid=Router.Send(drawing,access,Image);
            for(int i=0;i<4;i++) { now+=25000; Read(access); }
            now+=15000;
            slow.SetResult(Response(success));
            var done=paid.GetAwaiter().GetResult();
            Assert((string)done["_usedModel"]==Router.Model && calls.Count==beforeFailure+3,
                "approval polling supports a 115 second analysis without replay");
            TestProcessChat(access,drawing,calls);
            TestResearch(access,drawing,calls);
        }
    }
}
