package com.millnote.vision;

import org.json.JSONObject;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.net.URLStreamHandler;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.cert.Certificate;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.net.ssl.HttpsURLConnection;

/** Standalone JVM checks. Uses local test keys, a fake clock and an in-memory HTTPS transport. */
public final class ApprovalTests {
    private static final String PICTURE = "data:image/jpeg;base64,/9j/AA==";
    private static final String OK = "{\"model\":\"google/gemini-helium\",\"reasoning_effort\":\"medium\",\"choices\":[{" +
        "\"finish_reason\":\"stop\",\"message\":{\"content\":\"{\\\"length\\\":120}\"}}]}";
    private static final String CODE = "A2C4E6001234";
    private static int checks, loads, calls;
    private static long now = 1000;
    private static String token, reply;
    private static int status = 200, drawingStatus = 200;
    private static FakeConnection last, drawing;
    private static volatile String slow;
    private static CountDownLatch entered, resume;

    private static final class FakeConnection extends HttpsURLConnection {
        final ByteArrayOutputStream sent = new ByteArrayOutputStream();
        final boolean vision;
        boolean closed;
        FakeConnection(URL url) {
            super(url);
            vision = url.getPath().equals("/v3/drawing");
        }
        @Override public OutputStream getOutputStream() { return sent; }
        @Override public InputStream getInputStream() {
            return new ByteArrayInputStream((vision ? OK : reply).getBytes(StandardCharsets.UTF_8));
        }
        @Override public int getResponseCode() throws SocketTimeoutException {
            if (url.getPath().equals(slow)) {
                entered.countDown();
                try {
                    if (!resume.await(4,TimeUnit.SECONDS)) throw new SocketTimeoutException();
                } catch (InterruptedException e) { throw new SocketTimeoutException(); }
            }
            if (status == -1) throw new SocketTimeoutException(token);
            return vision ? drawingStatus : status;
        }
        @Override public void connect() {}
        @Override public void disconnect() { closed = true; }
        @Override public boolean usingProxy() { return false; }
        @Override public String getCipherSuite() { return "mock"; }
        @Override public Certificate[] getLocalCertificates() { return null; }
        @Override public Certificate[] getServerCertificates() { return null; }
        int specifiedLength() { return fixedContentLength; }
    }

    private static void require(boolean passed, String test) {
        if (!passed) throw new AssertionError(test);
        checks++;
    }
    private static void testSealing() throws Exception {
        KeyGenerator generator = KeyGenerator.getInstance("AES");
        generator.init(256);
        SecretKey key = generator.generateKey();
        byte[] sealed = DeviceToken.generate(key);
        token = DeviceToken.unwrap(key, sealed);
        require(token.matches("[a-f0-9]{64}") && sealed.length == 61, "random 256-bit token");
        require(DeviceToken.unwrap(key, sealed).equals(token), "same token after reload");
        require(!DeviceToken.unwrap(key, DeviceToken.generate(key)).equals(token), "fresh installation");
        try {
            DeviceToken.unwrap(generator.generateKey(), sealed);
            throw new AssertionError("wrong key");
        } catch (GeneralSecurityException expected) { checks++; }
        sealed[sealed.length - 1] ^= 1;
        try {
            DeviceToken.unwrap(key, sealed);
            throw new AssertionError("tampered record");
        } catch (GeneralSecurityException expected) { checks++; }
    }
    private static String response(String state) throws Exception {
        return new JSONObject().put("status", state).put("name", state.equals("new") ? "" : "홍길동")
            .put("code", CODE).put("secret", token).toString();
    }
    private static void checkRequest(FakeConnection conn, String path) {
        require(conn.getURL().toString().equals(Approval.ORIGIN + path), "fixed HTTPS endpoint");
        require(conn.closed && !conn.getInstanceFollowRedirects() && !conn.getUseCaches()
            && conn.getRequestMethod().equals("POST"), "no redirects or caches");
        require(("Bearer " + token).equals(conn.getRequestProperty("Authorization")), "device bearer");
        require(conn.specifiedLength() == conn.sent.size(), "request size");
    }
    private static void refused(Approval approval, boolean submit, Object name, int requests) {
        int before = calls;
        try {
            approval.check(submit, name);
            throw new AssertionError("invalid access result accepted");
        } catch (Approval.Failure error) {
            require(!approval.approved() && before + requests == calls &&
                !error.getMessage().contains(token) && error.getMessage().matches(".*[가-힣].*"),
                "rejected without credential disclosure");
        }
    }
    private static void blocked(Approval approval) throws Exception {
        int before = calls;
        try {
            approval.analyze(PICTURE);
            throw new AssertionError("drawing reached server without access");
        } catch (Approval.Failure error) {
            require(Approval.REQUIRED.equals(error.getMessage()) && before == calls, "denied locally");
        }
        try {
            approval.processChat("도금 추가");
            throw new AssertionError("chat reached server without access");
        } catch (Approval.Failure error) {
            require(Approval.REQUIRED.equals(error.getMessage()) && before == calls, "chat denied locally");
        }
    }

    private static void research(Approval approval) throws Exception {
        String message = "열처리 금액 조사";
        JSONObject spec = new JSONObject("{\"material\":\"S45C\",\"qty\":3,\"length\":39,\"width\":140,"
            + "\"height\":140,\"barDiameter\":null,\"tolerance\":0.01,\"ra\":1.6}");
        int before = calls;
        try { approval.researchPrice(message,spec); throw new AssertionError("unapproved estimate"); }
        catch (Approval.Failure denied) { require(calls==before,"price research requires approval"); }
        reply = response("approved");
        approval.check(false,null);
        for (JSONObject invalid : new JSONObject[]{null,new JSONObject(),new JSONObject(spec.toString()).put("image","private"),
                new JSONObject(spec.toString()).put("qty","3"),new JSONObject(spec.toString()).put("material",true)}) {
            before = calls;
            try { approval.researchPrice(message,invalid); throw new AssertionError("bad research request"); }
            catch (Approval.Failure | Vision.Failure denied) { require(calls==before,"research field validation"); }
        }
        String estimate = new JSONObject().put("action","estimate").put("name","열처리").put("price",3000)
            .put("basis","unit").put("reply","단가 예시").put("source","https://example.org/price").put("searched",true).toString();
        reply = estimate;
        JSONObject result = approval.researchPrice(message,spec);
        checkRequest(last,"/v3/process");
        JSONObject body = new JSONObject(last.sent.toString("UTF-8")), fields = body.getJSONObject("research");
        require(body.length()==2 && fields.length()==8 && message.equals(body.get("message")) &&
            fields.get("barDiameter")==JSONObject.NULL && fields.getDouble("ra")==1.6,"research fields only");
        require(result.length()==7 && result.getBoolean("searched") && result.getInt("price")==3000,"research output");
        try { approval.processChat(message); throw new AssertionError("estimate passed to ordinary chat"); }
        catch (Vision.Failure denied) { checks++; }
        reply = new JSONObject(estimate).put("source","").put("searched",false).toString();
        require(!approval.researchPrice(message,spec).getBoolean("searched"),"no search flagged");
        reply = "{\"action\":\"clarify\",\"name\":\"\",\"price\":null,\"basis\":null,\"reply\":\"재질 확인\"}";
        require(approval.researchPrice(message,spec).get("action").equals("clarify"),"allow clarification");
        for (String bad : new String[]{reply.replace("clarify","add").replace("\"\"","\"열처리\""),
                estimate.replace("3000","0"),estimate.replace("unit","lot"),estimate.replace("단가 예시","abc"),
                estimate.replace("https:","http:"),estimate.replace("true","\"true\"")}) {
            before = calls; reply = bad;
            try { approval.researchPrice(message,spec); throw new AssertionError("invalid estimate"); }
            catch (Vision.Failure denied) { require(calls==before+1,"invalid estimate not retried"); }
        }
    }

    private static void chat(Approval approval) throws Exception {
        reply = response("approved");
        approval.check(false, null);
        String message = "열처리 \"개당\" 3천 원 추가해줘";
        String valid = new JSONObject().put("action","add").put("name","열처리").put("price",3000)
            .put("basis","unit").put("reply","확인").put("metadata",token).toString();
        reply = valid;
        JSONObject item = approval.processChat(message);
        checkRequest(last,"/v3/process");
        JSONObject body = new JSONObject(last.sent.toString("UTF-8"));
        require(body.length()==1 && message.equals(body.get("message")), "only the chat message leaves the device");
        require(item.length()==5 && item.getInt("price")==3000 && !item.has("metadata"), "only allowed fields returned");
        reply = new JSONObject(valid).put("action","clarify").put("name","").put("price",JSONObject.NULL)
            .put("basis",JSONObject.NULL).toString();
        JSONObject clarification = approval.processChat("추가");
        require(clarification.get("price")==JSONObject.NULL && clarification.get("basis")==JSONObject.NULL,
            "unknown price and basis preserved");
        reply = new JSONObject(valid).put("price",0).put("basis","order").toString();
        require(approval.processChat(new String(new char[400]).replace('\0','가')).getInt("price")==0,
            "accept exact zero and boundary length");
        for (String input : new String[]{null, "", "　 ", "\ud800",new String(new char[401]).replace('\0','가')}) {
            int before = calls;
            try { approval.processChat(input); throw new AssertionError("bad chat input accepted"); }
            catch (Vision.Failure denied) { require(before == calls, "invalid chat blocked on device"); }
        }
        for (Object[] bad : new Object[][]{{"action","erase"},{"name","  "},{"name",new String(new char[33])},
                {"price","3000"},{"price",1.5},{"price",1000000001},{"price",-1},{"basis","bundle"},
                {"reply",true},{"reply",new String(new char[301])},{"error",token}}) {
            reply = new JSONObject(valid).put((String)bad[0],bad[1]).toString();
            int before = calls;
            try { approval.processChat(message); throw new AssertionError("bad chat reply accepted"); }
            catch (Vision.Failure denied) {
                require(!denied.getMessage().contains(token) && calls==before+1, "bad response rejected without replay");
            }
        }
        for (int code : new int[]{-1,302,400,402,413,415,422,429,502,503,504,403}) {
            int before = calls;
            status = code;
            try { approval.processChat(message); throw new AssertionError("HTTP chat error accepted"); }
            catch (Vision.Failure denied) {
                String error = denied.getMessage();
                require(calls==before+1 && !error.contains(token) && !error.contains("도면")
                    && (code==403?Approval.REQUIRED.equals(error):error.contains("공정")), "no retry or leak on chat error");
            } finally { status = 200; }
        }
        blocked(approval);
        reply = response("approved");
        approval.check(false,null);
        reply = valid;
        delay("/v3/process");
        FutureTask<Boolean> waiting = new FutureTask<>(() -> {
            try { approval.processChat(message); return true; }
            catch (Approval.Failure denied) { return false; }
        });
        new Thread(waiting).start();
        require(entered.await(2,TimeUnit.SECONDS), "chat started");
        approval.invalidate();
        resume.countDown();
        require(!waiting.get(2,TimeUnit.SECONDS), "discard chat reply after revocation");
    }
    private static void delay(String path) {
        slow = path;
        entered = new CountDownLatch(1);
        resume = new CountDownLatch(1);
    }
    private static void race(Approval approval) throws Exception {
        reply = response("approved");
        approval.check(false, null);
        delay("/v3/drawing");
        FutureTask<JSONObject> analysis = new FutureTask<>(() -> approval.analyze(PICTURE));
        new Thread(analysis).start();
        require(entered.await(2,TimeUnit.SECONDS), "drawing started");
        try {
            for (int i = 0; i < 4; i++) {
                now += 25_000;
                approval.check(false, null);
                require(!analysis.isDone() && approval.approved(), "poll during long analysis");
            }
            now += 15_000;
        } finally { resume.countDown(); }
        require(analysis.get(2,TimeUnit.SECONDS).getInt("length")==120, "successful drawing");
        checkRequest(drawing, "/v3/drawing");
        drawingStatus = 402;
        int before = calls;
        try {
            approval.analyze(PICTURE);
            throw new AssertionError("402 accepted");
        } catch (Vision.Failure payment) {
            require(payment.getMessage().contains("잔액") && approval.approved() && calls == before + 1,
                "balance error preserves approval without retry");
        }
        delay("/v1/access/status");
        FutureTask<Boolean> poll = new FutureTask<>(() -> {
            try { approval.check(false, null); return true; }
            catch (Approval.Failure denied) { return false; }
        });
        new Thread(poll).start();
        require(entered.await(2,TimeUnit.SECONDS), "status started");
        drawingStatus = 403;
        try {
            approval.analyze(PICTURE);
            throw new AssertionError("403 accepted");
        } catch (Vision.Failure denied) {
            require(Approval.REQUIRED.equals(denied.getMessage()) && !approval.approved(), "403 clears lease");
        } finally { resume.countDown(); }
        require(!poll.get(2,TimeUnit.SECONDS) && !approval.approved(), "prior approval cannot undo a 403");
        blocked(approval);
    }

    public static void main(String[] args) throws Exception {
        testSealing();
        URL.setURLStreamHandlerFactory(protocol -> "https".equals(protocol) ? new URLStreamHandler() {
            @Override protected HttpsURLConnection openConnection(URL url) {
                calls++;
                FakeConnection conn = new FakeConnection(url);
                if (conn.vision) drawing = conn;
                else last = conn;
                return conn;
            }
        } : null);
        Approval approval = new Approval(() -> now, () -> { loads++; return token; });
        blocked(approval);
        refused(new Approval(() -> now, () -> { throw new IllegalStateException(token); }), false, null, 0);
        refused(new Approval(() -> now, () -> "invalid"), false, null, 0);
        for (String state : new String[]{"new", "pending", "approved", "revoked", "rejected"}) {
            reply = response(state);
            JSONObject data = approval.check(false, null);
            checkRequest(last, "/v1/access/status");
            require(last.getReadTimeout()==8000 && last.getConnectTimeout()==5000, "short access timeouts");
            require("{}".equals(last.sent.toString("UTF-8")), "empty status body");
            require(data.length() == 3 && data.getString("status").equals(state)
                && data.getString("code").equals(CODE) && !data.toString().contains(token),
                "public status fields only");
            require(approval.approved() == state.equals("approved"), "approval required");
            if (!approval.approved()) blocked(approval);
        }
        require(loads == 1, "same credential used across polls");
        reply = response("pending");
        approval.check(true, "  홍길동　");
        checkRequest(last, "/v1/access/request");
        JSONObject body = new JSONObject(last.sent.toString("UTF-8"));
        require(body.length()==2 && body.getString("name").equals("홍길동")
            && body.getString("platform").equals("android"), "name trimmed and platform fixed");
        String full = new String(new char[30]).replace('\0','김') + "😀";
        approval.check(true, full);
        require(full.equals(new JSONObject(last.sent.toString("UTF-8")).getString("name")), "32 UTF-16 units");
        for (Object input : new Object[]{null, 1, "", "　 ", full+"김", "a\nb", "a\u007f", "a\u202e", "b\u2066", "a\ud800"})
            refused(approval, true, input, 0);

        String valid = response("approved");
        reply = valid;
        approval.check(false, null);
        now += 59999;
        require(approval.approved(), "lease still valid");
        now++;
        blocked(approval);
        for (int code : new int[]{-1, 302, 401, 403, 429, 500, 504}) {
            approval.check(false, null);
            status = code;
            refused(approval, false, null, 1);
            status = 200;
        }
        for (String invalid : new String[]{"", "{}", "[]", valid+"x", valid.replace(CODE, "ab0123456789"),
                valid.replace(CODE, "123"), valid.replace("approved", "APPROVED"), valid.replace("홍길동",""),
                valid.replace("approved", "new"),
                new JSONObject(valid).put("error","bad").toString(), new JSONObject(valid).put("name", 3).toString(),
                valid+new String(new char[2049]).replace('\0',' ')}) {
            reply = valid;
            approval.check(false, null);
            reply = invalid;
            refused(approval, false, null, 1);
        }
        race(approval);
        chat(approval);
        research(approval);
        System.out.println("PASS " + checks + " Android approval checks");
    }
}
