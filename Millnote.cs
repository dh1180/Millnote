using System;
using System.IO;
using System.Drawing;
using System.Text;
using System.Linq;
using System.Reflection;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using System.Runtime.InteropServices;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Dict = System.Collections.Generic.Dictionary<string,object>;

[assembly: AssemblyTitle("Millnote")]
[assembly: AssemblyDescription("3축 MCT 가공 견적")]
[assembly: AssemblyVersion("1.12.0.0")]

sealed class Millnote : Form {
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    static string root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Millnote");
    readonly WebView2 view = new WebView2();
    readonly JavaScriptSerializer js = new JavaScriptSerializer { MaxJsonLength=24000000 };
    readonly PdfImport pdfImport = new PdfImport();
    bool tracing, rendering;
#if !TEST
    bool sending;
    DeviceAccess access;
#endif
    string quotes { get {return Path.Combine(root,"quotes");} }
    const string Reference="C04615C8A4AB25041840A4BC997AD38C4EDE405B2C629FA06286AAB9800743D4";
    [STAThread] static void Main(){
        SetProcessDPIAware();
        System.Net.ServicePointManager.SecurityProtocol=System.Net.SecurityProtocolType.Tls12;
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new Millnote());
    }
    static string Resource(string name){
        using(var sr=new StreamReader(Assembly.GetExecutingAssembly().GetManifestResourceStream(name),Encoding.UTF8)) return sr.ReadToEnd();
    }
    Millnote() {
        Text="Millnote   ·   MCT 가공 견적";
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor=Color.FromArgb(245,247,250);
        StartPosition=FormStartPosition.CenterScreen;
        var area=Screen.PrimaryScreen.WorkingArea;
        float ratio;
        using(var g=CreateGraphics()) ratio=g.DpiX/96;
        Size=new Size(Math.Min((int)(1430*ratio),area.Width-18), Math.Min((int)(962*ratio),area.Height-12));
        MinimumSize=new Size(Math.Min(880,area.Width),Math.Min(580,area.Height));
        if(area.Width/ratio<1400 || area.Height/ratio<940) WindowState=FormWindowState.Maximized;
#if TEST
        root=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"test-data");
        WindowState=FormWindowState.Normal;
        ClientSize=new Size(1360,900);
        ShowInTaskbar=false;
        StartPosition=FormStartPosition.Manual;
        Location=new Point(-5000,0);
#endif
        view.Dock=DockStyle.Fill;
        Controls.Add(view);
        FormClosed+=(sender,ev)=>{if(!rendering)pdfImport.Close();};
        Shown+=Start;
    }
    async void Start(object o,EventArgs a){
        try{
            Directory.CreateDirectory(quotes);
#if !TEST
            access=DeviceAccess.Open(root);
#endif
            #if TEST
            Action<string> trace=x=>File.AppendAllText(Path.Combine(root,"trace.txt"),x+"\n");
            trace("before env");
#endif
            var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(root,"WebView"));
            #if TEST
            trace("env ready");
#endif
            await view.EnsureCoreWebView2Async(env);
#if TEST
            trace("webview ready");
            view.CoreWebView2.NavigationStarting+=(s,e)=>trace("url:"+e.Uri.Substring(0, Math.Min(55,e.Uri.Length)));
            view.CoreWebView2.NavigationCompleted+=async(s,e)=>trace("navigate:"+e.IsSuccess+" "+e.WebErrorStatus+" "+await view.CoreWebView2.ExecuteScriptAsync("document.body.innerText.slice(0,80)"));
            view.CoreWebView2.ProcessFailed+=(s,e)=>trace("error "+e.ProcessFailedKind);
#endif
            var w=view.CoreWebView2;
            float dpi;
            using(var g=CreateGraphics())dpi=g.DpiX/96f;
            Action fitScale=()=>{
                if(WindowState==FormWindowState.Minimized)return;
                double z=Math.Min(1.0, Math.Min(ClientSize.Width/(1130.0*dpi),ClientSize.Height/(690.0*dpi)));
                view.ZoomFactor=Math.Max(1.0/dpi,Math.Max(0.75,z));
#if TEST
                view.ZoomFactor=1.0/dpi;
#endif
            };
            fitScale();
            Resize+=(sender,ev)=>fitScale();
            w.Settings.AreDevToolsEnabled=false;
            w.Settings.AreDefaultContextMenusEnabled=false;
            w.Settings.AreBrowserAcceleratorKeysEnabled=false;
            w.Settings.IsPasswordAutosaveEnabled=false;
            w.Settings.IsGeneralAutofillEnabled=false;
            w.Settings.IsStatusBarEnabled=false;
            // Drawing gestures belong to the preview. Keep the rest of the
            // page and its quote inputs at the current application scale.
            w.Settings.IsPinchZoomEnabled=false;
            w.Settings.IsZoomControlEnabled=false;
            bool first=true; w.NavigationStarting+=(s,e)=>{ e.Cancel=!first || !(e.Uri=="about:blank" || e.Uri.StartsWith("data:text/html",StringComparison.Ordinal)); first=false; };
            w.NewWindowRequested+=(s,e)=>{e.Handled=true;};
            w.PermissionRequested+=(s,e)=>{e.State=CoreWebView2PermissionState.Deny;};
            w.WebMessageReceived+=OnMessage;
            string html=Resource("app.html");
#if TEST
            html=html.Replace("</body>","<script>"+Resource("test.js")+"</script></body>");
#endif
            w.NavigateToString(html);
        }catch(Exception err){
#if TEST
            File.WriteAllText(Path.Combine(root,"error.txt"),err.ToString());Close();
#else
            MessageBox.Show("앱을 시작하지 못했습니다. 압축을 모두 풀었는지, Microsoft Edge WebView2 런타임이 설치되어 있는지 확인하세요.\n\n"+err.Message,"Millnote");
            Close();
#endif
        }
    }
    static string Get(Dict args,string key){
        return args.ContainsKey(key)? args[key] as string ?? "":"";
    }
    static void WriteAtomic(string path, byte[] data){
        string tmp=path+"."+Guid.NewGuid().ToString("N")+".tmp";
        try{
            File.WriteAllBytes(tmp,data);
            if(File.Exists(path)) File.Replace(tmp,path,null);
            else File.Move(tmp,path);
        }finally{if(File.Exists(tmp))File.Delete(tmp);}
    }
    const int CadLimit=16*1024*1024;
    string CadPath(string id){
        if(!Regex.IsMatch(id,@"\A[a-f0-9]{32}\z")||!File.Exists(Path.Combine(quotes,id+".json")))
            throw new ApplicationException("보관함에서 해당 견적을 찾을 수 없습니다.");
        return Path.Combine(quotes,id+".cad");
    }
    static byte[] CheckCad(byte[] data){
        if(data.Length>CadLimit)throw new ApplicationException("DWG는 16 MB까지 보관할 수 있습니다.");
        if(data.Length<6||!Regex.IsMatch(Encoding.ASCII.GetString(data,0,6),@"\AAC10[0-9]{2}\z"))
            throw new ApplicationException("DWG 원본 형식을 확인하세요.");
        return data;
    }
    byte[] ReadCad(string id){
        string path=CadPath(id);
        var file=new FileInfo(path);
        if(!file.Exists)throw new ApplicationException("해당 견적의 DWG 원본을 찾을 수 없습니다.");
        if(file.Length>CadLimit)throw new ApplicationException("DWG는 16 MB까지 보관할 수 있습니다.");
        return CheckCad(File.ReadAllBytes(path));
    }
    static byte[] DecodeCad(string data){
        if(data.Length>((CadLimit+2)/3)*4)throw new ApplicationException("DWG는 16 MB까지 보관할 수 있습니다.");
        try{return CheckCad(Convert.FromBase64String(data));}
        catch(FormatException){throw new ApplicationException("DWG 데이터를 읽을 수 없습니다.");}
    }
    void RequireApproval(){
#if !TEST
        access.RequireApproval();
#endif
    }
    async Task<object> DispatchRequest(string action,Dict args){
        if(action=="accessStatus" || action=="accessRequest"){
#if TEST
            return new {status="approved",code="012345ABCDEF",name="Millnote Smoke Test"};
#else
            return await access.Refresh(action=="accessRequest",Get(args,"name"));
#endif
        }
        RequireApproval();
        var result=await DispatchApproved(action,args);
        // Do not return archive or drawing data if access changed while waiting.
        RequireApproval();
        return result;
    }
    async Task<object> DispatchApproved(string action,Dict args){
        if(action=="status")return new {ready=true,model=Router.Model,reasoning_effort=Router.ReasoningEffort};
        if(action=="analyze"||action=="probe"||action=="processChat"||action=="researchPrice"){
#if TEST
            throw new ApplicationException("테스트 모드에서는 네트워크 분석을 사용할 수 없습니다.");
#else
            if(sending)throw new ApplicationException("이미 분석 중입니다.");
            sending=true;
            try {
                if(action=="probe")return await RouterProbe.Run(access);
                if(action=="processChat")return await Router.ProcessChat(access,Get(args,"message"));
                if(action=="researchPrice")return await Router.ResearchPrice(access,Get(args,"message"),
                    args.ContainsKey("research")?args["research"] as Dict:null);
                return await Router.Analyze(access,Get(args,"image"));
            }
            finally {sending=false;}
#endif
        }
        if(action=="pdfImportOpen"||action=="pdfImportPage"||action=="pdfImportClose"){
            if(rendering)throw new ApplicationException("앞선 PDF 작업이 끝난 뒤 다시 시도하세요.");
            rendering=true;
            try{
                if(action=="pdfImportClose"){pdfImport.Close();return true;}
                if(action=="pdfImportOpen"){
                    string data=Get(args,"data");
                    int count=await Task.Run(()=>pdfImport.Open(data));
                    return new {pages=count};
                }
                if(!args.ContainsKey("page")||!(args["page"] is int))
                    throw new ApplicationException("PDF 페이지 번호를 확인하세요.");
                int index=(int)args["page"];
                bool preview=args.ContainsKey("preview")&&true.Equals(args["preview"]);
                string image=await Task.Run(()=>pdfImport.Render(index,preview));
                return new {image=image};
            }finally{
                rendering=false;
                if(IsDisposed||Disposing)pdfImport.Close();
            }
        }
        if(action=="cadAttach"){
            string id=Get(args,"id"), data=Get(args,"data"), from=Get(args,"fromId");
            if((data.Length==0)==(from.Length==0))
                throw new ApplicationException("보관할 DWG 원본을 하나 선택하세요.");
            string path=CadPath(id);
            if(File.Exists(path))throw new ApplicationException("이미 DWG 원본이 보관된 견적입니다.");
            await Task.Run(()=>WriteAtomic(path,from.Length==0?DecodeCad(data):ReadCad(from)));
            return true;
        }
        if(action=="cadExport"){
            string id=Get(args,"id");
            byte[] data=await Task.Run(()=>ReadCad(id));
            string path;
#if TEST
            path=Path.Combine(root,"export.dwg");
#else
            using(var dialog=new SaveFileDialog {Filter="DWG 도면|*.dwg",DefaultExt="dwg",AddExtension=true,
                    OverwritePrompt=true,FileName="Millnote_"+DateTime.Now.ToString("yyyyMMdd_HHmm")+".dwg"}){
                if(dialog.ShowDialog(this)!=DialogResult.OK)return false;
                path=dialog.FileName;
                if(!string.Equals(Path.GetExtension(path),".dwg",StringComparison.OrdinalIgnoreCase))
                    throw new ApplicationException("파일 이름에 .dwg 확장자를 사용하세요.");
            }
#endif
            RequireApproval();
            await Task.Run(()=>WriteAtomic(path,data));
            return true;
        }
        if(action=="ocr"){
            if(tracing)throw new ApplicationException("앞선 문자 인식이 끝나면 다시 시도하세요.");
            tracing=true;
            try{
                var raw=Get(args,"image");
                if(!Regex.IsMatch(raw,@"^data:image/(png|jpeg);base64,")||raw.Length>18000000)throw new ApplicationException("이미지를 열 수 없습니다.");
                byte[] bytes=Convert.FromBase64String(raw.Substring(raw.IndexOf(',')+1));
                using(var sha=SHA256.Create()){
                    var hash=BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-","");
                    if(hash==Reference)return new {reference=1}; if(hash=="776FAECAC101F6DCCAB3E3A50320A2D2AA4E6045180A6CB7EB50157BF2B57003")return new {reference=2};
                }
                var text=await Task.Run(()=>Ocr.Read(bytes));
                return new {text=text};
            }finally{tracing=false;}
        }
        if(action=="save"){
            string id=Guid.NewGuid().ToString("N");
            string path=Path.Combine(quotes,id+".json");
            var item=(Dict)args["item"];
            item["date"]=DateTime.Now.ToString("yyyy.MM.dd HH:mm");
            item["id"]=id;
            string image=Get(item,"image");
            item.Remove("image");
            if(image.Length>0){
                if(!Regex.IsMatch(image,@"^data:image/(png|jpeg);base64,")||image.Length>18000000)throw new ApplicationException("이미지를 저장할 수 없습니다.");
                WriteAtomic(Path.Combine(quotes,id+".img"), Encoding.ASCII.GetBytes(image));
            }
            try { WriteAtomic(path, Encoding.UTF8.GetBytes(js.Serialize(item))); }
            catch {File.Delete(Path.Combine(quotes,id+".img"));throw;}
            return id;
        }
        if(action=="list"){
            var items=new System.Collections.Generic.List<Dict>();
            foreach(var file in new DirectoryInfo(quotes).GetFiles("*.json").OrderByDescending(f=>f.LastWriteTimeUtc)){
                try {
                    var row=js.Deserialize<Dict>(File.ReadAllText(file.FullName));
                    items.Add(new Dict{{"id",Path.GetFileNameWithoutExtension(file.Name)},{"name",row["name"]},{"date",row["date"]},{"summary",row["summary"]},{"groupId",Get(row,"groupId")},{"groupIndex",row.ContainsKey("groupIndex")?row["groupIndex"]:0}});
                }catch{continue;}
            }
            return items;
        }
        if(action=="get"||action=="delete"){
            string id=Get(args,"id");
            if(!Regex.IsMatch(id,@"\A[a-f0-9]{32}\z")) throw new ApplicationException("파일 정보가 올바르지 않습니다.");
            string path=Path.Combine(quotes,id+".json");
            string img=Path.Combine(quotes,id+".img");
            if(action=="delete"){File.Delete(Path.Combine(quotes,id+".cad"));File.Delete(img);File.Delete(path);return true;}
            var item=js.Deserialize<Dict>(File.ReadAllText(path));
            if(File.Exists(img))item["image"]=File.ReadAllText(img);
            return item;
        }
        if(action=="pdf"){
            await Task.Yield();
            string path;
#if TEST
            path=Path.Combine(root,Get(args,"test")=="multi"?"multi.pdf":"quote.pdf");
#else
            using(var dialog=new SaveFileDialog {Filter="PDF 문서|*.pdf",DefaultExt="pdf",AddExtension=true,OverwritePrompt=true,FileName="Millnote_"+DateTime.Now.ToString("yyyyMMdd_HHmm")+".pdf"}){
                if(dialog.ShowDialog(this)!=DialogResult.OK)return false;
                path=dialog.FileName; if(!string.Equals(Path.GetExtension(path),".pdf",StringComparison.OrdinalIgnoreCase))throw new ApplicationException("파일 이름에 .pdf 확장자를 사용하세요.");
            }
#endif
            RequireApproval();
            var settings=view.CoreWebView2.Environment.CreatePrintSettings();
            settings.ShouldPrintBackgrounds=true; settings.ShouldPrintHeaderAndFooter=false;
            settings.PageWidth=210/25.4; settings.PageHeight=297/25.4;
            settings.MarginTop=settings.MarginBottom=settings.MarginLeft=settings.MarginRight=0;
            using(var pdf=await view.CoreWebView2.PrintToPdfStreamAsync(settings))
            using(var ms=new MemoryStream()){
                await pdf.CopyToAsync(ms);
                if(ms.Length<800)throw new ApplicationException("PDF를 만들지 못했습니다.");
                RequireApproval();
                WriteAtomic(path,ms.ToArray());
            }
            return true;
        }
#if TEST
        if(action=="pdfFixture")return Convert.ToBase64String(File.ReadAllBytes(Path.Combine(root,Get(args,"test")=="multi"?"multi.pdf":"quote.pdf")));
        if(action=="testimage")return "data:image/png;base64,"+Convert.ToBase64String(File.ReadAllBytes(Path.Combine(root,Get(args,"name")=="demo"?"demo.png":"ref.png")));
        if(action=="capture"){
            if(Get(args,"name")=="small")ClientSize=new Size(1190,692);
            if(Get(args,"name")=="phone") { MinimumSize=new Size(320,480);ClientSize=new Size(390,844); }
            if(Get(args,"name")=="normal")ClientSize=new Size(1360,900);
            await Task.Delay(250);
            using(var fs=File.Create(Path.Combine(root,Get(args,"name")+".png"))) await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,fs);
            return true;
        }
        if(action=="done"){
            File.WriteAllText(Path.Combine(root,"result.txt"),Get(args,"message"));
            BeginInvoke(new Action(Close));return null;
        }
#endif
        throw new ApplicationException("지원하지 않는 요청입니다.");
    }
    async void OnMessage(object sender,CoreWebView2WebMessageReceivedEventArgs e){
        int id=0; string action=""; object data=null; string error=null;
        try{
            var envelope=js.Deserialize<Dict>(e.WebMessageAsJson);
            id=Convert.ToInt32(envelope["id"]);action=Get(envelope,"action");
            data=await DispatchRequest(action,(Dict)envelope["args"]);
        }catch(Exception ex){
            if(ex is ApplicationException)error=ex.Message;
            else if(action=="accessStatus"||action=="accessRequest")error="승인 서버 연결을 확인하지 못했습니다. 잠시 후 다시 시도하세요.";
            else if(action=="analyze"||action=="probe"||action=="processChat"||action=="researchPrice")error="Millnote 분석 서버에 연결하지 못했습니다. 인터넷 연결과 응답 시간을 확인하세요.";
            else if(action=="ocr")error="문자 인식을 사용할 수 없습니다. Windows OCR 언어 팩을 확인하거나 사양을 입력하세요.";
            else error="작업을 마치지 못했습니다. 저장 위치와 파일 권한을 확인하세요.";
#if TEST
            File.AppendAllText(Path.Combine(root,"error.txt"),ex.ToString()+"\n");
#endif
        }
        if(!IsDisposed && !view.IsDisposed)try{view.CoreWebView2.PostWebMessageAsJson(js.Serialize(new {id=id,data=data,error=error}));}catch{}
    }
}
