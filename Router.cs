using System;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Dict = System.Collections.Generic.Dictionary<string,object>;

static class Router {
    public const string Model = "google/gemma-4-31b-it:free";
    const string Endpoint = DeviceAccess.Origin+"/v1/drawing";
    static readonly HttpClient Client = new HttpClient(new HttpClientHandler {
        AllowAutoRedirect=false, UseCookies=false
    }) { Timeout=TimeSpan.FromSeconds(100), MaxResponseContentBufferSize=1024*1024 };

    public static string ErrorMessage(int code) {
        string why=code==401||code==403?"앱의 분석 권한을 확인할 수 없습니다. 최신 배포본을 사용하세요.":
            code==402?"무료 분석을 사용할 수 없습니다. 잠시 후 다시 시도하세요.":
            code==429?"무료 요청 한도에 도달했거나 모델이 혼잡합니다. 잠시 후 다시 시도하세요.":
            code==404||code==502||code==503||code==504?"지금 무료 Gemma 모델을 사용할 수 없습니다. 잠시 후 다시 시도하세요.":
            code==400||code==413||code==415?"도면 형식과 이미지 크기를 확인하세요.":
            code==422?"도면 사양을 읽지 못했습니다. 더 선명한 도면을 사용하세요.":"잠시 후 다시 시도하세요.";
        return "AI 분석 오류 "+code+" · "+why;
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

    internal static HttpRequestMessage Request(string image, string access) {
        if(!DeviceAccess.ValidToken(access))
            throw new ApplicationException(DeviceAccess.Required);
        // ByteArrayContent provides an exact length without chunked encoding.
        var content=new ByteArrayContent(Encoding.UTF8.GetBytes(Build(image)));
        content.Headers.ContentType=new MediaTypeHeaderValue("application/json");
        var message=new HttpRequestMessage(HttpMethod.Post,Endpoint);
        message.Headers.Authorization=new AuthenticationHeaderValue("Bearer",access);
        message.Content=content;
        return message;
    }

    public static Dict Parse(string text) {
        var js = new JavaScriptSerializer { RecursionLimit=16 };
        try {
            var answer=js.Deserialize<Dict>(text);
            if(answer.ContainsKey("error") || (string)answer["model"]!=Model) throw new FormatException();
            var first=(Dict)((System.Collections.IList)answer["choices"])[0];
            if((string)first["finish_reason"]!="stop") throw new FormatException();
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
            throw new ApplicationException("Gemma 분석 결과를 확인할 수 없습니다. 원본 해상도를 확인하고 다시 시도하세요.");
        }
    }

    public static Task<Dict> Analyze(DeviceAccess access,string image) {
        return Send(Client,access,image);
    }

    internal static async Task<Dict> Send(HttpClient client,DeviceAccess access,string image) {
        using(var msg=access.DrawingRequest(image))
        using(var resp=await client.SendAsync(msg).ConfigureAwait(false)) {
            int code=(int)resp.StatusCode;
            if(code==401 || code==403) {
                access.Invalidate();
                throw new ApplicationException(DeviceAccess.Required);
            }
            access.RequireApproval();
            if(code!=200) throw new ApplicationException(ErrorMessage(code));
            return Parse(await resp.Content.ReadAsStringAsync().ConfigureAwait(false));
        }
    }
}
