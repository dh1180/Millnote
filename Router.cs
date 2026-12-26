using System;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Dict = System.Collections.Generic.Dictionary<string,object>;

static class Router {
    public const string Model = "google/gemini-helium";
    public const string ReasoningEffort = "medium";
    // The paid endpoint is separate from older clients. Model, effort and
    // pricing settings belong to the relay, never to the drawing payload.
    internal const int TimeoutSeconds=135;
    const string Endpoint = DeviceAccess.Origin+"/v3/drawing";
    const string ProcessEndpoint = DeviceAccess.Origin+"/v3/process";
    static readonly HttpClient Client = new HttpClient(new HttpClientHandler {
        AllowAutoRedirect=false, UseCookies=false
    }) { Timeout=TimeSpan.FromSeconds(TimeoutSeconds), MaxResponseContentBufferSize=1024*1024 };

    public static string ErrorMessage(int code,bool chat=false) {
        string why=code==401||code==403?"앱의 분석 권한을 확인할 수 없습니다. 최신 배포본을 사용하세요.":
            code==402?"OpenRouter 잔액이 부족하거나 결제 한도에 도달했습니다. 관리자에게 문의하세요.":
            code==429?"분석 요청 한도에 도달했거나 모델이 혼잡합니다. 잠시 후 다시 시도하세요.":
            code==404||code==503?"지금 Gemini Helium을 사용할 수 없습니다. 관리자에게 문의하세요.":
            code==502?"Gemini Helium의 분석 결과를 확인할 수 없습니다. 관리자에게 문의하세요.":
            code==504?"Gemini Helium 응답 시간이 초과됐습니다. 다시 요청하면 별도 비용이 발생할 수 있습니다.":
            code==400||code==413||code==415?(chat?"공정 요청을 1~400자로 입력하세요.":"도면 형식과 이미지 크기를 확인하세요."):
            code==422?(chat?"공정 이름과 금액 기준을 확인하세요.":"도면 사양을 읽지 못했습니다. 더 선명한 도면을 사용하세요."):"잠시 후 다시 시도하세요.";
        return (chat?"공정 채팅 오류 ":"AI 분석 오류 ")+code+" · "+why;
    }

    public static string Build(string image) {
        if(string.IsNullOrEmpty(image) || image.Length>18000000 ||
           !(image.StartsWith("data:image/png;base64,",StringComparison.Ordinal) ||
             image.StartsWith("data:image/jpeg;base64,",StringComparison.Ordinal)))
            throw new ApplicationException("도면 형식과 이미지 크기를 확인하세요.");
        int offset=image.IndexOf(',')+1;
        if(image.Length==offset || (image.Length-offset)%4!=0)
            throw new ApplicationException("도면 이미지를 다시 선택하세요.");
        int end=image.Length-(image.EndsWith("==",StringComparison.Ordinal)?2:image.EndsWith("=",StringComparison.Ordinal)?1:0);
        for(int i=offset;i<end;i++) {
            char c=image[i];
            if(!(c>='A'&&c<='Z'||c>='a'&&c<='z'||c>='0'&&c<='9'||c=='+'||c=='/'))
                throw new ApplicationException("도면 이미지를 다시 선택하세요.");
        }
        // The prefix and validated Base64 alphabet need no JSON escaping.
        return "{\"image\":\"" + image + "\"}";

    }

    const string BadResearch="단가 조사에 필요한 재질과 수량, 치수를 확인하세요.";
    static readonly string[] ResearchFields={"material","qty","length","width","height","barDiameter","tolerance","ra"};

    static string ProcessBody(string message,Dict research) {
        const string invalid="공정 요청을 1~400자로 입력하세요.";
        if(message==null || message.Length>400 || string.IsNullOrWhiteSpace(message.Trim('\uFEFF')))
            throw new ApplicationException(invalid);
        try { new UTF8Encoding(false,true).GetByteCount(message); }
        catch(EncoderFallbackException) { throw new ApplicationException(invalid); }
        var js=new JavaScriptSerializer();
        if(research==null)return js.Serialize(new {message=message});
        if(research.Count!=ResearchFields.Length)throw new ApplicationException(BadResearch);
        var clean=new Dict();
        foreach(string key in ResearchFields) {
            object value;
            if(!research.TryGetValue(key,out value))throw new ApplicationException(BadResearch);
            if(value!=null) {
                if(key=="material") {
                    if(!(value is string))throw new ApplicationException(BadResearch);
                } else if(!(value is int || value is long || value is decimal ||
                    (value is double && !double.IsNaN((double)value) && !double.IsInfinity((double)value))))
                    throw new ApplicationException(BadResearch);
            }
            clean[key]=value;
        }
        return js.Serialize(new {message=message,research=clean});
    }

    internal static HttpRequestMessage Request(string input, string access, bool chat=false,Dict research=null) {
        if(!DeviceAccess.ValidToken(access))
            throw new ApplicationException(DeviceAccess.Required);
        // ByteArrayContent provides an exact length without chunked encoding.
        var content=new ByteArrayContent(Encoding.UTF8.GetBytes(chat?ProcessBody(input,research):Build(input)));
        content.Headers.ContentType=new MediaTypeHeaderValue("application/json");
        var message=new HttpRequestMessage(HttpMethod.Post,chat?ProcessEndpoint:Endpoint);
        message.Headers.Authorization=new AuthenticationHeaderValue("Bearer",access);
        message.Content=content;
        return message;
    }

    public static Dict Parse(string text) {
        var js = new JavaScriptSerializer { RecursionLimit=16 };
        try {
            var answer=js.Deserialize<Dict>(text);
            // Only the relay envelope can attest to the requested settings.
            // Generated drawing text must never supply the model or effort.
            if(answer.ContainsKey("error") || (string)answer["model"]!=Model ||
               (string)answer["reasoning_effort"]!=ReasoningEffort) throw new FormatException();
            var first=(Dict)((System.Collections.IList)answer["choices"])[0];
            if(first.ContainsKey("error") || (string)first["finish_reason"]!="stop") throw new FormatException();
            var content=(string)((Dict)first["message"])["content"];
            var parsed=js.Deserialize<Dict>(content);
            var fields=new Dict();
            foreach(string name in new[]{"material","length","width","height","holes","slots","pockets","taps",
                    "tolerance","ra","boss","cross","curved","faces","jig","note"}) {
                object value;
                if(parsed.TryGetValue(name,out value) && value!=null) fields[name]=value;
            }
            if(fields.Count==0) throw new FormatException();
            fields["_usedModel"]=Model;
            return fields;
        } catch {
            throw new ApplicationException("Gemini Helium의 모델 설정 또는 분석 결과를 확인할 수 없어 사양을 적용하지 않았습니다.");
        }
    }

    public static Task<Dict> Analyze(DeviceAccess access,string image) {
        return Send(Client,access,image);
    }

    public static Task<Dict> ProcessChat(DeviceAccess access,string message) {
        return Send(Client,access,message,true);
    }

    public static Task<Dict> ResearchPrice(DeviceAccess access,string message,Dict research) {
        if(research==null)throw new ApplicationException(BadResearch);
        return Send(Client,access,message,true,research);
    }

    static bool ValidSource(string value) {
        if(value=="")return true;
        Uri uri;
        return value!=null && value.Length<=350 && !Regex.IsMatch(value,@"[\s\\\x00-\x1F\x7F]") &&
            value.StartsWith("https://",StringComparison.OrdinalIgnoreCase) &&
            Uri.TryCreate(value,UriKind.Absolute,out uri) && uri.Scheme=="https" && uri.Host!="" && uri.UserInfo=="";
    }

    static Dict ParseProcess(string text,bool researching) {
        try {
            var raw=new JavaScriptSerializer { RecursionLimit=4, MaxJsonLength=8192 }.Deserialize<Dict>(text);
            string action=(string)raw["action"], name=(string)raw["name"], reply=(string)raw["reply"];
            string basis=(string)raw["basis"];
            object price=raw["price"];
            if(raw.ContainsKey("error") || (action!=(researching?"estimate":"add") && action!="clarify")
                || name==null || name.Length>32 || (action!="clarify" && string.IsNullOrWhiteSpace(name.Trim('\uFEFF')))
                || reply==null || reply.Length>300
                || (basis!=null && basis!="unit" && basis!="order")
                || (price!=null && (!(price is int) || (int)price<0 || (int)price>1000000000)))
                throw new FormatException();
            var result=new Dict { {"action",action},{"name",name},{"price",price},{"basis",basis},{"reply",reply} };
            if(action=="estimate") {
                if(raw.Count!=7 || price==null || (int)price<1 || basis==null || !Regex.IsMatch(reply,"[가-힣]")
                    || !ValidSource(raw["source"] as string) || !(raw["searched"] is bool))
                    throw new FormatException();
                result["source"]=raw["source"];
                result["searched"]=raw["searched"];
            } else if(researching && raw.Count!=5) throw new FormatException();
            return result;
        } catch(Exception) {
            throw new ApplicationException("공정 채팅 응답을 확인할 수 없어 견적을 변경하지 않았습니다.");
        }
    }

    internal static async Task<Dict> Send(HttpClient client,DeviceAccess access,string input,bool chat=false,Dict research=null) {
        // Never replay a paid request after a timeout or transport failure.
        try {
            using(var msg=chat?access.ProcessRequest(input,research):access.DrawingRequest(input))
            using(var resp=await client.SendAsync(msg).ConfigureAwait(false)) {
                int code=(int)resp.StatusCode;
                if(code==401 || code==403) {
                    access.Invalidate();
                    throw new ApplicationException(DeviceAccess.Required);
                }
                access.RequireApproval();
                if(code!=200) throw new ApplicationException(ErrorMessage(code,chat));
                string text=await resp.Content.ReadAsStringAsync().ConfigureAwait(false);
                return chat?ParseProcess(text,research!=null):Parse(text);
            }
        } catch(OperationCanceledException) {
            throw new ApplicationException((chat?"공정 채팅":"분석")+" 응답 대기 시간이 초과됐습니다. 다시 요청하면 별도 비용이 발생할 수 있습니다.");
        } catch(HttpRequestException) {
            throw new ApplicationException("분석 서버 연결이 끊겼습니다. 인터넷 연결을 확인하세요. 다시 요청하면 별도 비용이 발생할 수 있습니다.");
        }
    }
}
