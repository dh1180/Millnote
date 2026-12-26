package com.millnote.vision;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.pdf.PdfRenderer;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.os.SystemClock;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.MessageDigest;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Date;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;

/** Standalone Android shell. Only the bundled, self-contained document has a bridge. */
public final class MainActivity extends Activity {
    private static final String PAGE = "file:///android_asset/index.html";
    private static final int PICK = 41, CREATE_DWG = 42;
    private static final int MAX_DOCUMENT_BYTES = 12 * 1024 * 1024;
    private static final int MAX_RENDER_BYTES = 3500000;
    // Close the renderer on its owning thread, including when the Activity is
    // destroyed while a page is being rasterized.
    private final ExecutorService worker = Executors.newSingleThreadExecutor(task ->
        new Thread(() -> {
            try { task.run(); } finally { closePdfImport(); }
        }, "Millnote-worker"));
    // Status polling continues independently while a drawing is being analyzed.
    private final ExecutorService accessWorker = Executors.newSingleThreadExecutor();
    private final Approval access = new Approval(SystemClock::elapsedRealtime,
        () -> DeviceToken.load(getNoBackupFilesDir()));
    private WebView web;
    private ValueCallback<Uri[]> picker;
    private String exportingQuote;
    private int exportRequest;
    private File quotes;
    // Accessed only on the worker thread.
    private PdfRenderer importPdf;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        quotes = new File(getFilesDir(),"quotes");
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.WHITE);
        web = new WebView(this);
        root.addView(web, -1, -1);
        if (Build.VERSION.SDK_INT >= 35) {
            root.setOnApplyWindowInsetsListener((v,insets) -> {
                v.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());
                return insets;
            });
            root.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR |
                View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        }
        setContentView(root);
        WebSettings cfg = web.getSettings();
        cfg.setJavaScriptEnabled(true);
        // Keep pinch gestures inside the drawing surface, leaving the controls at device scale.
        cfg.setSupportZoom(false);
        cfg.setBuiltInZoomControls(false);
        cfg.setAllowFileAccess(false); // file:///android_asset/ remains available.
        cfg.setAllowContentAccess(false);
        cfg.setAllowFileAccessFromFileURLs(false);
        cfg.setAllowUniversalAccessFromFileURLs(false);
        cfg.setBlockNetworkLoads(true);
        cfg.setCacheMode(WebSettings.LOAD_NO_CACHE);
        cfg.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest req) {
                return true;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView w,String url) {
                return true;
            }
            @Override public void onPageStarted(WebView w,String url,Bitmap icon) {
                if (!PAGE.equals(url)) {
                    w.removeJavascriptInterface("MillnoteNative");
                    w.stopLoading();
                }
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView w,ValueCallback<Uri[]> callback,
                    FileChooserParams params) {
                if (!access.approved()) { callback.onReceiveValue(null); return true; }
                if (picker != null) picker.onReceiveValue(null);
                picker = callback;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                // Many providers mark DWGs as generic binary or vendor-specific.
                // Filter the selected content URIs after picking instead.
                intent.setType("*/*");
                intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,params.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE);
                try { startActivityForResult(intent,PICK); }
                catch (RuntimeException e) {
                    picker=null; callback.onReceiveValue(null);
                    Toast.makeText(MainActivity.this,"파일 선택기를 열 수 없습니다.",Toast.LENGTH_SHORT).show();
                }
                return true;
            }
        });
        web.addJavascriptInterface(new Bridge(),"MillnoteNative");
        web.loadUrl(PAGE);
    }

    @Override protected void onActivityResult(int request,int code,Intent data) {
        super.onActivityResult(request,code,data);
        if (request==CREATE_DWG) {
            if (exportingQuote==null) return;
            String quoteId=exportingQuote;
            int id=exportRequest;
            exportingQuote=null;
            if (!access.approved()) { reply(id,null,Approval.REQUIRED); return; }
            if (code!=RESULT_OK) { reply(id,false,null); return; }
            Uri destination=data==null?null:data.getData();
            if (destination==null || !"content".equals(destination.getScheme()) ||
                destination.getAuthority()==null) {
                reply(id,null,"파일 앱에서 DWG 저장 위치를 다시 선택하세요.");
                return;
            }
            worker.execute(() -> writeCadExport(id,quoteId,destination));
            return;
        }
        if (request!=PICK || picker==null) return;
        ValueCallback<Uri[]> cb=picker;
        picker=null;
        if (!access.approved()) { cb.onReceiveValue(null); return; }
        ArrayList<Uri> candidates = new ArrayList<>();
        if (code==RESULT_OK && data!=null) {
            ClipData items=data.getClipData();
            int count=items==null?1:items.getItemCount();
            for (int i=0;i<count;i++) {
                Uri uri=items==null?data.getData():items.getItemAt(i).getUri();
                if (uri==null || !"content".equals(uri.getScheme())) continue;
                if (!candidates.contains(uri)) candidates.add(uri);
            }
        }
        if (candidates.isEmpty()) { cb.onReceiveValue(null); return; }
        worker.execute(() -> {
            ArrayList<Uri> selected = new ArrayList<>();
            for (Uri uri:candidates) {
                if (!access.approved()) break;
                if (isDrawing(uri)) selected.add(uri);
            }
            runOnUiThread(() -> {
                if (isFinishing() || isDestroyed()) return;
                if (!access.approved()) { cb.onReceiveValue(null); return; }
                if (selected.size()!=candidates.size())
                    Toast.makeText(this,"이미지, PDF, DWG 이외의 파일은 제외했습니다.",Toast.LENGTH_LONG).show();
                cb.onReceiveValue(selected.isEmpty()?null:selected.toArray(new Uri[0]));
            });
        });
    }

    private boolean isDrawing(Uri uri) {
        try {
            String mime=getContentResolver().getType(uri);
            if (mime!=null && mime.toLowerCase(Locale.ROOT).matches(
                "image/(png|jpeg|webp|bmp|x-ms-bmp)|application/(x-)?pdf|[^/]+/(x-|vnd[.])?(autocad[.])?dwg"))
                return true;
        } catch (RuntimeException ignored) {}
        String name=uri.getLastPathSegment();
        try (Cursor rows=getContentResolver().query(uri,
                new String[]{OpenableColumns.DISPLAY_NAME},null,null,null)) {
            if (rows!=null && rows.moveToFirst() && !rows.isNull(0)) name=rows.getString(0);
        } catch (RuntimeException ignored) {}
        return name!=null && name.toLowerCase(Locale.ROOT).matches(".*[.](png|jpe?g|webp|bmp|pdf|dwg)");
    }

    @Override public void onBackPressed() {
        web.evaluateJavascript("(function(){var d=document.querySelector('dialog[open]');"+
            "if(d){d.close();return 'stay'}if(document.fullscreenElement){document.exitFullscreen();return 'stay'}"+
            "if(document.body.classList.contains('expanded')){document.getElementById('full').click();return 'stay'}"+
            "return (typeof dirty!=='undefined' && dirty)?'confirm':'exit'})()",result -> {
                if ("\"stay\"".equals(result)) return;
                if ("\"exit\"".equals(result)) { finish();return; }
                new AlertDialog.Builder(this).setMessage("저장하지 않은 변경사항을 버리고 종료할까요?")
                    .setNegativeButton("취소",null).setPositiveButton("종료",(d,i)->finish()).show();
            });
    }
    @Override protected void onDestroy() {
        if (picker!=null) picker.onReceiveValue(null);
        access.invalidate();
        accessWorker.shutdownNow();
        worker.shutdownNow();
        web.removeJavascriptInterface("MillnoteNative");
        ((FrameLayout)web.getParent()).removeView(web);
        web.destroy();
        super.onDestroy();
    }

    private static final class Notice extends Exception {
        Notice(String message) { super(message); }
    }

    public final class Bridge {
        @JavascriptInterface public void postMessage(final String message) {
            try {
                // Parse small control envelopes here. Large drawings stay on the worker.
                if (message != null && message.length() <= 4096) {
                    JSONObject envelope = new JSONObject(message);
                    String action = envelope.getString("action");
                    int id = envelope.getInt("id");
                    if ("accessStatus".equals(action) || "accessRequest".equals(action)) {
                        JSONObject args = envelope.optJSONObject("args");
                        Object name = args == null ? null : args.opt("name");
                        accessWorker.execute(() -> checkAccess(id, "accessRequest".equals(action), name));
                        return;
                    }
                    if (!access.approved()) { reply(id,null,Approval.REQUIRED); return; }
                }
                boolean permitted = access.approved();
                worker.execute(() -> handle(message, permitted));
            } catch (RejectedExecutionException ignored) { /* Activity already destroyed. */ }
            catch (org.json.JSONException ignored) { /* No valid request envelope. */ }
        }

        private void checkAccess(int id, boolean submit, Object name) {
            try { deliver(id, access.check(submit, name), null, true); }
            catch (Approval.Failure denied) { deliver(id,null,denied.getMessage(),true); }
        }

        private void handle(String message, boolean permitted) {
            int number=0;
            String action="";
            try {
                JSONObject request=new JSONObject(message);
                number=request.getInt("id");
                action=request.getString("action");
                final int id=number;
                if (!permitted || !access.approved()) { reply(id,null,Approval.REQUIRED); return; }
                if ("pdf".equals(action)) {
                    runOnUiThread(()->print(id));
                    return;
                }
                if ("cadExport".equals(action)) {
                    String quoteId=request.getJSONObject("args").optString("id");
                    savedCad(quoteId);
                    runOnUiThread(()->chooseCadDestination(id,quoteId));
                    return;
                }
                reply(id,dispatch(action,request.getJSONObject("args")),null);
            } catch (Notice | Vision.Failure | Approval.Failure e) {
                reply(number,null,e.getMessage());
            } catch (Exception e) {
                reply(number,null,"analyze".equals(action)||"probe".equals(action)||"processChat".equals(action)||"researchPrice".equals(action)
                    ?"분석 서버 연결이 끊겼습니다. 인터넷 연결을 확인하세요. 다시 요청하면 별도 비용이 발생할 수 있습니다."
                    :"작업을 완료할 수 없습니다. 입력값과 기기의 저장 공간을 확인하세요.");
            }
        }
    }
    private void reply(int id,Object value,String error) {
        deliver(id, value, error, false);
    }

    private void deliver(int id,Object value,String error,boolean control) {
        try {
            JSONObject json=new JSONObject().put("id",id).put("data",value==null?JSONObject.NULL:value)
                .put("error",error==null?JSONObject.NULL:error);
            boolean requiresApproval = !control || (value instanceof JSONObject
                && "approved".equals(((JSONObject) value).optString("status")));
            String response=json.toString().replace("\u2028","\\u2028").replace("\u2029","\\u2029");
            runOnUiThread(()->{
                if (isFinishing() || isDestroyed() || !PAGE.equals(web.getUrl())) return;
                if (requiresApproval && !access.approved()) {
                    // Discard results completed after revocation or lease expiry.
                    web.evaluateJavascript("window.millnoteReceive({id:"+id+
                        ",data:null,error:'"+Approval.REQUIRED+"'});",null);
                } else web.evaluateJavascript("window.millnoteReceive("+response+");",null);
            });
        } catch (Exception ignored) {}
    }

    // Leave the printable DOM intact until Android releases the adapter.
    private void print(final int id) {
        if (isFinishing() || isDestroyed()) return;
        if (!access.approved()) { reply(id,null,Approval.REQUIRED); return; }
        try {
            final PrintDocumentAdapter adapter=web.createPrintDocumentAdapter("Millnote");
            PrintDocumentAdapter callback=new PrintDocumentAdapter() {
                @Override public void onStart() {adapter.onStart();}
                @Override public void onLayout(PrintAttributes oldAttrs,PrintAttributes attrs,
                        CancellationSignal signal,LayoutResultCallback cb,Bundle extras) {
                    if (!access.approved()) { cb.onLayoutFailed("기기 승인을 다시 확인하세요."); return; }
                    adapter.onLayout(oldAttrs,attrs,signal,cb,extras);
                }
                @Override public void onWrite(PageRange[] pages,ParcelFileDescriptor fd,
                        CancellationSignal signal,WriteResultCallback cb) {
                    if (!access.approved()) {
                        try { fd.close(); } catch (IOException ignored) {}
                        cb.onWriteFailed("기기 승인을 다시 확인하세요.");
                        return;
                    }
                    adapter.onWrite(pages,fd,signal,cb);
                }
                @Override public void onFinish() {
                    try {adapter.onFinish();} finally {reply(id,true,null);}
                }
            };
            PrintManager printer=(PrintManager)getSystemService(PRINT_SERVICE);
            if (printer==null || printer.print("Millnote",callback,
                new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                .setMinMargins(PrintAttributes.Margins.NO_MARGINS).build())==null)
                throw new IllegalStateException();
        } catch (RuntimeException e) {reply(id,null,"기기의 인쇄 서비스를 확인하세요.");}
    }

    private Object dispatch(String action,JSONObject args) throws Exception {
        if (!access.approved()) throw new Notice(Approval.REQUIRED);
        switch (action) {
            case "status": return new JSONObject().put("model",Vision.MODEL)
                .put("reasoning_effort",Vision.REASONING_EFFORT).put("ready",true).put("remember",false);
            case "pdfImportOpen": return openPdfImport(args.optString("data"));
            case "pdfImportPage": return renderPdfPage(args.optInt("page",-1),args.optBoolean("preview",false));
            case "pdfImportClose": closePdfImport(); return true;
            case "cadAttach": return attachCad(args);
            case "analyze": return access.analyze(args.getString("image"));
            case "researchPrice":
            case "processChat":
                Object message = args.opt("message");
                String text = message instanceof String ? (String)message : null;
                return "researchPrice".equals(action) ? access.researchPrice(text,args.optJSONObject("research"))
                    : access.processChat(text);
            case "probe":
                JSONObject answer=access.analyze(testImage());
                if (!"SUS304".equals(answer.optString("material")) ||
                    !dimension(answer,"length",120) || !dimension(answer,"width",12) || !dimension(answer,"height",8))
                    throw new Notice("서버에 연결됐지만 재질이나 치수가 테스트 도면과 다릅니다. 실제 판독값도 검토해 주세요.");
                return "연결 성공 · 테스트 이미지의 SUS304와 120 × 12 × 8 mm를 확인했습니다."
                    +" · "+answer.getString("_usedModel")+" · 추론 중간";
            case "ocr":
                String image=args.optString("image");
                if (image.startsWith("data:image/png;base64,") && image.length()<100000) {
                    byte[] digest=MessageDigest.getInstance("SHA-256").digest(
                        Base64.decode(image.substring(image.indexOf(',')+1),Base64.DEFAULT));
                    StringBuilder hash=new StringBuilder();
                    for(byte b:digest) hash.append(String.format(Locale.US,"%02X",b & 255));
                    if ("C04615C8A4AB25041840A4BC997AD38C4EDE405B2C629FA06286AAB9800743D4".contentEquals(hash))
                        return new JSONObject().put("reference",1);
                    if ("776FAECAC101F6DCCAB3E3A50320A2D2AA4E6045180A6CB7EB50157BF2B57003".contentEquals(hash))
                        return new JSONObject().put("reference",2);
                }
                return new JSONObject().put("text","").put("unavailable",true);
            case "save": return save(args.getJSONObject("item"));
            case "list":
                JSONArray list=new JSONArray();
                File[] files=quotes.listFiles((dir,name)->name.matches("[a-f0-9]{32}\\.meta"));
                if (files==null) return list;
                Arrays.sort(files,(a,b)->Long.compare(b.lastModified(),a.lastModified()));
                for(File f:files) {
                    try {list.put(loadJSON(f));} catch (Exception ignored) {}
                }
                return list;
            case "get":
            case "delete":
                String id=args.getString("id");
                if (!id.matches("[a-f0-9]{32}")) throw new Notice("기록 ID가 올바르지 않습니다.");
                File file=new File(quotes,id+".json");
                if ("get".equals(action)) return loadJSON(file);
                Files.deleteIfExists(new File(quotes,id+".cad.part").toPath());
                Files.deleteIfExists(new File(quotes,id+".cad").toPath());
                Files.deleteIfExists(file.toPath());
                Files.deleteIfExists(new File(quotes,id+".meta").toPath());
                return true;
            default: throw new Notice("지원하지 않는 기능입니다.");
        }
    }

    private File cadPath(String id) throws Exception {
        if (!id.matches("[a-f0-9]{32}")) throw new Notice("보관함 ID가 올바르지 않습니다.");
        File meta=new File(quotes,id+".meta");
        if (!meta.isFile() || !new File(quotes,id+".json").isFile() || !id.equals(loadJSON(meta).optString("id")))
            throw new Notice("보관함에 저장된 견적을 찾지 못했습니다.");
        return new File(quotes,id+".cad");
    }

    private static void checkCad(File file) throws IOException,Notice {
        if (!file.isFile() || file.length()<6 || file.length()>MAX_DOCUMENT_BYTES)
            throw new Notice("저장된 DWG 원본이 없거나 파일 크기가 올바르지 않습니다.");
        byte[] signature=new byte[6];
        try (DataInputStream in=new DataInputStream(Files.newInputStream(file.toPath()))) {
            in.readFully(signature);
        }
        if (!new String(signature,StandardCharsets.US_ASCII).matches("AC10[0-9]{2}"))
            throw new Notice("DWG 파일의 형식을 확인하세요.");
    }

    private File savedCad(String quoteId) throws Exception {
        File file=cadPath(quoteId);
        checkCad(file);
        return file;
    }

    private boolean attachCad(JSONObject args) throws Exception {
        File target=cadPath(args.optString("id"));
        if (target.exists()) throw new Notice("이 견적에는 이미 DWG 원본이 있습니다.");
        String sourceId=args.optString("fromId",""),encoded=args.optString("data","");
        if (sourceId.isEmpty()==encoded.isEmpty()) throw new Notice("첨부할 DWG 원본을 확인하세요.");
        File source=sourceId.isEmpty()?null:savedCad(sourceId);
        if (encoded.length()>4*(MAX_DOCUMENT_BYTES/3))
            throw new Notice("DWG는 파일당 12MB까지 보관할 수 있습니다.");
        File temp=new File(quotes,target.getName()+".part");
        try {
            try (OutputStream out=Files.newOutputStream(temp.toPath())) {
                if (source==null) decodeDocument(encoded,out);
                else Files.copy(source.toPath(),out);
            }
            checkCad(temp);
            Files.move(temp.toPath(),target.toPath());
            return true;
        } finally { temp.delete(); }
    }

    private void chooseCadDestination(int id,String quoteId) {
        if (isFinishing() || isDestroyed()) return;
        if (!access.approved()) { reply(id,null,Approval.REQUIRED); return; }
        if (exportingQuote!=null) { reply(id,null,"진행 중인 DWG 내보내기를 먼저 마치세요."); return; }
        String stamp=new SimpleDateFormat("yyyyMMdd_HHmmss",Locale.US).format(new Date());
        Intent intent=new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE).setType("image/vnd.dwg")
            .putExtra(Intent.EXTRA_TITLE,"Millnote_"+stamp+".dwg");
        exportRequest=id;
        exportingQuote=quoteId;
        try { startActivityForResult(intent,CREATE_DWG); }
        catch (RuntimeException e) {
            exportingQuote=null;
            reply(id,null,"DWG 저장 위치를 선택할 파일 앱을 열지 못했습니다.");
        }
    }

    private void writeCadExport(int id,String quoteId,Uri destination) {
        try {
            if (!access.approved()) throw new Notice(Approval.REQUIRED);
            // Recheck the record after returning from the system document picker.
            File source=savedCad(quoteId);
            if (!access.approved()) throw new Notice(Approval.REQUIRED);
            try (OutputStream out=getContentResolver().openOutputStream(destination,"w")) {
                if (out==null) throw new IOException();
                Files.copy(source.toPath(),out);
            }
            reply(id,true,null);
        } catch (Notice e) { reply(id,null,e.getMessage()); }
        catch (Exception e) { reply(id,null,"DWG를 저장할 수 없습니다. 저장 위치와 남은 용량을 확인하세요."); }
    }

    private static void decodeDocument(String data,OutputStream out) throws IOException,Notice {
        int padding=data.indexOf('=');
        if (data.length()%4!=0 || (padding>=0 && padding<data.length()-2))
            throw new Notice("도면 파일의 인코딩이 올바르지 않습니다.");
        java.util.Base64.Decoder decoder=java.util.Base64.getDecoder();
        try {
            for (int pos=0;pos<data.length();pos+=65536) {
                String slice=data.substring(pos,Math.min(pos+65536,data.length()));
                out.write(decoder.decode(slice));
            }
        } catch (IllegalArgumentException e) { throw new Notice("도면 파일을 다시 선택하세요."); }
    }

    private void closePdfImport() {
        if (importPdf==null) return;
        try { importPdf.close(); } finally { importPdf=null; }
    }

    private JSONObject openPdfImport(String data) throws Notice {
        closePdfImport();
        if (data.isEmpty()) throw new Notice("빈 PDF 파일입니다.");
        if (data.length()>4*(MAX_DOCUMENT_BYTES/3))
            throw new Notice("PDF는 파일당 12MB까지 열 수 있습니다. 필요한 페이지만 분리해 주세요.");
        File temp=null;
        ParcelFileDescriptor fd=null;
        boolean ready=false;
        try {
            temp=File.createTempFile("millnote-", ".pdf",getCacheDir());
            try (OutputStream out=Files.newOutputStream(temp.toPath())) {
                fd=ParcelFileDescriptor.open(temp,ParcelFileDescriptor.MODE_READ_ONLY);
                // A seekable descriptor is required by PdfRenderer. Unlink the
                // private file before writing so a crash cannot leave a PDF behind.
                Files.delete(temp.toPath());
                temp=null;
                decodeDocument(data,out);
            }
            importPdf=new PdfRenderer(fd);
            fd=null; // Owned by PdfRenderer from this point.
            int pages=importPdf.getPageCount();
            if (pages<1) throw new Notice("페이지가 없는 PDF입니다.");
            JSONObject response=new JSONObject().put("pages",pages);
            ready=true;
            return response;
        } catch (Notice e) { throw e; }
        catch (SecurityException e) {
            throw new Notice("보호된 PDF를 열 수 없습니다. 암호가 없는 PDF를 선택하세요.");
        } catch (OutOfMemoryError e) {
            throw new Notice("메모리가 부족합니다. PDF를 여러 파일로 나눠 주세요.");
        } catch (Exception e) {
            throw new Notice("PDF를 열 수 없습니다. 손상·암호 설정과 기기 저장 공간을 확인하세요.");
        } finally {
            if (!ready) closePdfImport();
            if (fd!=null) try { fd.close(); } catch (IOException ignored) {}
            if (temp!=null) temp.delete();
        }
    }

    // Discard bytes beyond the bridge budget without buffering full-size scans.
    private static final class PreviewBuffer extends ByteArrayOutputStream {
        boolean overflow;
        @Override public void write(byte[] data,int off,int len) {
            if (overflow || len>MAX_RENDER_BYTES-count) { overflow=true; return; }
            super.write(data,off,len);
        }
        @Override public void write(int b) {
            if (overflow || count==MAX_RENDER_BYTES) { overflow=true; return; }
            super.write(b);
        }
        String encode(Bitmap bitmap,Bitmap.CompressFormat format,int quality) {
            reset();
            overflow=false;
            if (!bitmap.compress(format,quality,this) || overflow || count==0) return null;
            String prefix=format==Bitmap.CompressFormat.PNG?"data:image/png;base64,":"data:image/jpeg;base64,";
            return prefix+Base64.encodeToString(buf,0,count,Base64.NO_WRAP);
        }
    }

    private JSONObject renderPdfPage(int index,boolean preview) throws Notice {
        if (importPdf==null) throw new Notice("먼저 PDF를 다시 선택하세요.");
        if (index<0 || index>=importPdf.getPageCount()) throw new Notice("페이지 번호를 확인하세요.");
        Bitmap bitmap=null;
        try (PdfRenderer.Page page=importPdf.openPage(index)) {
            int w=page.getWidth(),h=page.getHeight();
            if (w<=0 || h<=0) throw new IOException();
            double scale=(preview?650.0:2300.0)/Math.max(w,h);
            int width=Math.max(1,(int)Math.round(w*scale)),height=Math.max(1,(int)Math.round(h*scale));
            bitmap=Bitmap.createBitmap(width,height,Bitmap.Config.ARGB_8888);
            bitmap.eraseColor(Color.WHITE);
            page.render(bitmap,null,null,PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
            PreviewBuffer sink=new PreviewBuffer();
            String image=sink.encode(bitmap,Bitmap.CompressFormat.PNG,100);
            if (image==null) image=sink.encode(bitmap,Bitmap.CompressFormat.JPEG,93);
            if (image==null) image=sink.encode(bitmap,Bitmap.CompressFormat.JPEG,80);
            if (image==null) throw new IOException();
            return new JSONObject().put("image",image);
        } catch (OutOfMemoryError e) {
            throw new Notice("페이지를 그릴 메모리가 부족합니다. PDF를 분리하거나 해상도를 낮춰 주세요.");
        } catch (Exception e) {
            throw new Notice("PDF "+(index+1)+"페이지를 읽지 못했습니다. 이미지로 변환해서 다시 시도하세요.");
        } finally {
            if (bitmap!=null) bitmap.recycle();
        }
    }

    private static JSONObject loadJSON(File file) throws Exception {
        return new JSONObject(new String(Files.readAllBytes(file.toPath()),StandardCharsets.UTF_8));
    }
    private String save(JSONObject item) throws Exception {
        if (!quotes.isDirectory() && !quotes.mkdirs()) throw new IOException();
        String id=UUID.randomUUID().toString().replace("-","");
        String date=new SimpleDateFormat("yyyy.MM.dd HH:mm",Locale.US).format(new Date());
        item.put("date",date).put("id",id);
        JSONObject meta=new JSONObject().put("id",id).put("date",date)
            .put("name",item.optString("name")).put("summary",item.optString("summary"));
        for (String field : new String[]{"groupId","groupIndex"})
            if (item.has(field)) meta.put(field,item.get(field));
        File record=new File(quotes,id+".json"), index=new File(quotes,id+".meta");
        try {
            // The small index appears last so the archive never lists partial images.
            Files.write(record.toPath(),item.toString().getBytes(StandardCharsets.UTF_8));
            Files.write(index.toPath(),meta.toString().getBytes(StandardCharsets.UTF_8));
            return id;
        } catch (IOException e) { record.delete(); index.delete(); throw e; }
    }

    private static String testImage() {
        Bitmap bmp=Bitmap.createBitmap(960,380,Bitmap.Config.ARGB_8888);
        Canvas canvas=new Canvas(bmp);
        canvas.drawColor(Color.WHITE);
        Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
        paint.setColor(Color.BLACK);
        paint.setTextSize(36);
        canvas.drawText("RECTANGULAR BAR / FINISHED PART",48,58,paint);
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(3);
        canvas.drawRect(55,90,905,175,paint);
        paint.setStyle(Paint.Style.FILL);
        paint.setTextSize(40);
        canvas.drawText("MATERIAL SUS304",48,235,paint);
        canvas.drawText("LENGTH x WIDTH x HEIGHT",48,285,paint);
        canvas.drawText("120 x 12 x 8 mm",48,345,paint);
        ByteArrayOutputStream sink=new ByteArrayOutputStream();
        bmp.compress(Bitmap.CompressFormat.PNG,100,sink);
        bmp.recycle();
        return "data:image/png;base64,"+Base64.encodeToString(sink.toByteArray(),Base64.NO_WRAP);
    }
    private static boolean dimension(JSONObject obj,String name,int expected) {
        return obj.opt(name) instanceof Number && obj.optDouble(name)==expected;
    }
}
