using System;
using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Dict = System.Collections.Generic.Dictionary<string,object>;

// Local to the Windows user. Persist only the protected device identity, never
// an approval result. A new application process must contact the owner service.
static class DeviceIdentity {
    static readonly byte[] Context=Encoding.UTF8.GetBytes("Millnote/Windows/device/v1");

    public static string Load(string root) {
        byte[] secret=null;
        try {
            string path=Path.Combine(root,"device.bin");
            if(!File.Exists(path)) {
                secret=new byte[32];
                using(var random=RandomNumberGenerator.Create()) random.GetBytes(secret);
                byte[] encrypted=ProtectedData.Protect(secret,Context,DataProtectionScope.CurrentUser);
                string temp=path+"."+Guid.NewGuid().ToString("N")+".tmp";
                try {
                    File.WriteAllBytes(temp,encrypted);
                    // Concurrent first launches share the identity installed first.
                    try { File.Move(temp,path); }
                    catch(IOException) { if(!File.Exists(path)) throw; }
                } finally { if(File.Exists(temp)) File.Delete(temp); }
                Array.Clear(secret,0,secret.Length);
            }
            var file=new FileInfo(path);
            if(file.Length<1 || file.Length>4096 || (file.Attributes&FileAttributes.ReparsePoint)!=0)
                throw new InvalidDataException();
            secret=ProtectedData.Unprotect(File.ReadAllBytes(path),Context,DataProtectionScope.CurrentUser);
            if(secret.Length!=32) throw new InvalidDataException();
            return BitConverter.ToString(secret).Replace("-","").ToLowerInvariant();
        } catch(Exception) {
            // Never silently replace an unreadable identity with a new request.
            throw new ApplicationException("이 Windows 계정의 기기 인증 정보를 열 수 없습니다. 저장 공간과 계정 권한을 확인하세요.");
        } finally { if(secret!=null) Array.Clear(secret,0,secret.Length); }
    }
}

sealed class DeviceAccess {
    internal const string Origin="https://millnote-vision-1a50cbdba049.mjdh1936.workers.dev";
    internal const string Required="ACCESS_REQUIRED";
    const long LeaseMs=60000;
    const string ConnectionError="승인 서버에 연결하지 못했습니다. 인터넷 연결을 확인한 뒤 다시 시도하세요.";
    const string InvalidReply="승인 상태를 확인할 수 없습니다. 잠시 후 다시 시도하세요.";
    readonly string token;
    readonly HttpClient client;
    readonly Func<long> clock;
    readonly object sync=new object();
    readonly SemaphoreSlim checking=new SemaphoreSlim(1,1);
    long approvedAt=-1, revision;

    public static DeviceAccess Open(string root) {
        var timer=Stopwatch.StartNew();
        var http=new HttpClient(new HttpClientHandler { AllowAutoRedirect=false, UseCookies=false }) {
            Timeout=TimeSpan.FromSeconds(12), MaxResponseContentBufferSize=4096
        };
        return new DeviceAccess(DeviceIdentity.Load(root),http,()=>timer.ElapsedMilliseconds);
    }

    internal static bool ValidToken(string identity) {
        return Regex.IsMatch(identity??"",@"\A[a-f0-9]{64}\z");
    }

    internal DeviceAccess(string identity,HttpClient http,Func<long> monotonicMilliseconds) {
        if(!ValidToken(identity))
            throw new ApplicationException("기기 인증 정보를 확인할 수 없습니다.");
        token=identity;
        client=http;
        clock=monotonicMilliseconds;
    }

    public void RequireApproval() {
        lock(sync) {
            long now=clock();
            if(approvedAt<0 || now<approvedAt || now-approvedAt>=LeaseMs) {
                approvedAt=-1;
                throw new ApplicationException(Required);
            }
        }
    }

    public void Invalidate() {
        lock(sync) { approvedAt=-1; ++revision; }
    }

    public HttpRequestMessage DrawingRequest(string image) {
        RequireApproval();
        return Router.Request(image,token);
    }

    public HttpRequestMessage ProcessRequest(string message,Dict research=null) {
        RequireApproval();
        return Router.Request(message,token,true,research);
    }

    const string Forbidden=@"[\x00-\x1f\x7f\u202A-\u202E\u2066-\u2069]";
    static string TrimName(string name) {
        return Regex.Replace(name,@"\A[\p{Z}\uFEFF]+|[\p{Z}\uFEFF]+\z","");
    }
    static bool ValidName(string name) {
        return !string.IsNullOrEmpty(name) && name.Length<=32 && name==TrimName(name)
            && !Regex.IsMatch(name,Forbidden)
            && Regex.IsMatch(name,@"\A(?:[^\uD800-\uDFFF]|[\uD800-\uDBFF][\uDC00-\uDFFF])+\z");
    }

    static Dict Parse(string text) {
        var value=new JavaScriptSerializer { RecursionLimit=4, MaxJsonLength=4096 }.Deserialize<Dict>(text);
        string status=value["status"] as string, code=value["code"] as string, name=value["name"] as string;
        if(value.ContainsKey("error") || !Regex.IsMatch(code??"",@"\A[A-F0-9]{12}\z")
            || (status!="new" && status!="pending" && status!="approved" && status!="rejected" && status!="revoked")
            || (status=="new" ? name!="" : !ValidName(name))) throw new FormatException();
        // Only the public display fields cross the WebView bridge.
        return new Dict { {"status",status},{"code",code},{"name",name} };
    }

    public async Task<Dict> Refresh(bool request,string name) {
        if(request) {
            const string invalid="이름을 제어 문자 없이 1~32자로 입력하세요.";
            if(name==null || name.Length>256 || Regex.IsMatch(name,Forbidden))
                throw new ApplicationException(invalid);
            name=TrimName(name);
            if(!ValidName(name)) throw new ApplicationException(invalid);
        }
        if(!await checking.WaitAsync(0).ConfigureAwait(false))
            throw new ApplicationException("승인 상태를 확인하고 있습니다. 잠시 후 다시 시도하세요.");
        try {
            long start,version;
            lock(sync) { start=clock(); version=revision; }
            string json=request ? new JavaScriptSerializer().Serialize(new {name=name,platform="windows"}) : "{}";
            using(var message=new HttpRequestMessage(HttpMethod.Post,Origin+"/v1/access/"+(request?"request":"status"))) {
                message.Headers.Authorization=new AuthenticationHeaderValue("Bearer",token);
                message.Headers.ExpectContinue=false;
                message.Content=new StringContent(json,Encoding.UTF8,"application/json");
                using(var reply=await client.SendAsync(message).ConfigureAwait(false)) {
                    int code=(int)reply.StatusCode;
                    if(code==401 || code==403) throw new ApplicationException(Required);
                    if(code==400 && request) throw new ApplicationException("신청자 이름을 확인하고 다시 신청하세요.");
                    if(code==429) throw new ApplicationException("승인 요청이 많습니다. 잠시 후 다시 시도하세요.");
                    if(code!=200) throw new ApplicationException(ConnectionError);
                    Dict data;
                    try {
                        data=Parse(await reply.Content.ReadAsStringAsync().ConfigureAwait(false));
                    } catch(Exception) {
                        throw new ApplicationException(InvalidReply);
                    }
                    lock(sync) {
                        // An AI denial arriving during a poll takes precedence
                        // over that older status response.
                        long now=clock();
                        if(version!=revision || now<start || now-start>=LeaseMs)
                            throw new ApplicationException(Required);
                        approvedAt=(string)data["status"]=="approved" ? start : -1;
                    }
                    return data;
                }
            }
        } catch(ApplicationException) { Invalidate(); throw; }
        catch(OperationCanceledException) {
            Invalidate();
            throw new ApplicationException("승인 서버 응답이 지연되고 있습니다. 잠시 후 다시 시도하세요.");
        }
        catch(Exception) { Invalidate(); throw new ApplicationException(ConnectionError); }
        finally { checking.Release(); }
    }
}
