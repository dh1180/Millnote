using System;
using System.Net.Http;
using System.Web.Script.Serialization;
using Dict = System.Collections.Generic.Dictionary<string,object>;

static class RouterTests {
    static void Assert(bool ok, string label) {
        if(!ok) throw new Exception(label);
        Console.WriteLine("PASS "+label);
    }

    static void Reject(Action request, string label) {
        try { request(); }
        catch(ApplicationException) { Assert(true,label);return; }
        throw new Exception(label);
    }

    static void Main() {
        var js=new JavaScriptSerializer();
        const string image="data:image/png;base64,AA==";
        const string jpeg="data:image/jpeg;base64,/9j/";
        string example=new string('a',64);
        Assert(Router.Model=="google/gemini-helium","single pinned model");
        Assert(Router.ReasoningEffort=="medium","require medium reasoning effort");
        Assert(Router.TimeoutSeconds==135,"allow for medium reasoning time");
        using(var request=Router.Request(image,example)) {
            Assert(request.Method==HttpMethod.Post && request.RequestUri.AbsoluteUri==
                "https://millnote-vision-1a50cbdba049.mjdh1936.workers.dev/v3/drawing","fixed HTTPS drawing endpoint");
            Assert(request.Headers.Authorization.Scheme=="Bearer" && request.Headers.Authorization.Parameter==example,
                "device bearer in header");
            var body=request.Content.ReadAsStringAsync().Result;
            Assert(request.Content.Headers.ContentLength==body.Length,"explicit upload length");
            Assert(request.Content.Headers.ContentType.MediaType=="application/json","JSON content");
            var fields=js.Deserialize<Dict>(body);
            Assert(fields.Count==1 && (string)fields["image"]==image,"image only, no key or model override");
        }
        Assert((string)js.Deserialize<Dict>(Router.Build(jpeg))["image"]==jpeg,"JPEG support");
        Reject(()=>Router.Request(image,""),"no anonymous request");
        foreach(var invalid in new[]{null,"","file:///example","https://example.org/image.png",
            "data:image/png;base64,","data:image/png;base64,AA","data:image/svg+xml;base64,AA==",
            "data:image/jpeg;base64,AA=A","data:image/png;base64,AA&=","data:image/png;base64,AA\nA",
            "data:application/pdf;base64,AA==","data:image/png;base64,"+new string('A',18000000)}) {
            Reject(()=>Router.Build(invalid),"reject invalid image");
        }
        Assert(Router.ErrorMessage(429).Contains("한도"),"rate limit guidance");
        Assert(Router.ErrorMessage(404).Contains("Gemini Helium"),"model unavailable");
        Assert(Router.ErrorMessage(402).Contains("잔액") && Router.ErrorMessage(402).Contains("관리자"),
            "insufficient OpenRouter balance guidance");
        Assert(Router.ErrorMessage(504).Contains("비용"),"potential duplicate charge warning");
        Assert(Router.ErrorMessage(403).Contains("권한"),"access revoked");
        Assert(Router.ErrorMessage(413).Contains("크기"),"upload too large");
        var sample=js.Serialize(new {material="SM45C",length=65,taps=3,boss=true,note="안내",
            _usedModel="spoof",model="spoof",reasoning_effort="medium",price=1,quantity=4});
        Func<string,string,string,string> envelope=(model,content,finish)=>js.Serialize(
            new {model=model,reasoning_effort=Router.ReasoningEffort,choices=new[]{new{finish_reason=finish,message=new {content=content}}}});
        var valid=Router.Parse(envelope(Router.Model,sample,"stop"));
        Assert((string)valid["material"]=="SM45C"&&(int)valid["taps"]==3&&(bool)valid["boss"],"parsed drawing fields");
        Assert((string)valid["_usedModel"]==Router.Model,"ignore model spoof");
        Assert(!valid.ContainsKey("price")&&!valid.ContainsKey("quantity"),"ignore unrelated fields");
        Assert(!valid.ContainsKey("reasoning_effort")&&!valid.ContainsKey("model"),"ignore settings in generated content");
        foreach(var id in new[]{null,"","openrouter/free","vendor/model:free","google/gemma-4-31b-it:free",
                "google/gemini-helium:free","google/gemini-helium:online","google/gemini-helium "}) {
            Reject(()=>Router.Parse(envelope(id,sample,"stop")),"reject unverified or mismatched model");
        }
        var settings=js.Deserialize<Dict>(envelope(Router.Model,sample,"stop"));
        settings.Remove("reasoning_effort");
        Reject(()=>Router.Parse(js.Serialize(settings)),"missing effort even when content says medium");
        foreach(var effort in new object[]{null,"","low","high","MEDIUM","medium ",true,new {effort="medium"}}) {
            settings["reasoning_effort"]=effort;
            Reject(()=>Router.Parse(js.Serialize(settings)),"reject malformed or mismatched effort");
        }
        foreach(var malformed in new[]{null,"","no JSON","{}","{\"_usedModel\":\"spoof\"}","{\"width\":null}","[]",
                "prefix "+sample,"{\"content\":\"unknown\"}"}) {
            Reject(()=>Router.Parse(envelope(Router.Model,malformed,"stop")),"reject incomplete result");
        }
        var error=js.Deserialize<Dict>(envelope(Router.Model,sample,"stop"));
        error["error"]="upstream failed";
        Reject(()=>Router.Parse(js.Serialize(error)),"response includes error");
        Reject(()=>Router.Parse(envelope(Router.Model,sample,"length")),"truncated response");
        Reject(()=>Router.Parse(js.Serialize(new {model=Router.Model,reasoning_effort="medium",
            choices=new[]{new {finish_reason="stop",error="failed",message=new {content=sample}}}})),
            "choice-level error blocks the result");
        Reject(()=>Router.Parse(js.Serialize(new {model=Router.Model,reasoning_effort="medium",choices=new object[0]})),"empty choices");
    }
}
