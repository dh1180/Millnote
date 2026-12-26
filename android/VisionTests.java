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
import java.security.cert.Certificate;
import javax.net.ssl.HttpsURLConnection;

/**
 * Standalone JVM tests with org.json on the test classpath.
 * No network, Android device, real device token or provider credentials are used.
 */
public final class VisionTests {
    private static final String PASS = new String(new char[64]).replace('\0', 'a');
    private static final String PICTURE = "data:image/jpeg;base64,/9j/AA==";
    private static final String OK = "{\"model\":\"google/gemini-helium\",\"reasoning_effort\":\"medium\",\"choices\":[{" +
        "\"finish_reason\":\"stop\",\"message\":{\"content\":\"{\\\"length\\\":120,\\\"_usedModel\\\":\\\"forged\\\"," +
        "\\\"reasoning_effort\\\":\\\"medium\\\",\\\"cost\\\":10}\"}}]}";
    private static FakeConnection connection;
    private static String reply = OK;
    private static int code = 200;
    private static int tests, calls;

    private static final class FakeConnection extends HttpsURLConnection {
        final ByteArrayOutputStream sent = new ByteArrayOutputStream();
        boolean closed;
        FakeConnection(URL url) { super(url); }
        @Override public OutputStream getOutputStream() { return sent; }
        @Override public InputStream getInputStream() {
            return new ByteArrayInputStream(reply.getBytes(StandardCharsets.UTF_8));
        }
        @Override public int getResponseCode() throws SocketTimeoutException {
            if (code == -1) throw new SocketTimeoutException(PASS);
            return code;
        }
        @Override public void connect() {}
        @Override public void disconnect() { closed = true; }
        @Override public boolean usingProxy() { return false; }
        @Override public String getCipherSuite() { return "mock"; }
        @Override public Certificate[] getLocalCertificates() { return null; }
        @Override public Certificate[] getServerCertificates() { return null; }
        int specifiedLength() { return fixedContentLength; }
    }

    private static void check(boolean passed, String name) {
        if (!passed) throw new AssertionError(name);
        tests++;
    }
    private static String refused(String image, String pass, boolean sent, String name) throws Exception {
        int initial = calls;
        try {
            Vision.analyze(image, pass);
            throw new AssertionError(name);
        } catch (Vision.Failure expected) {
            String message = expected.getMessage();
            check(calls == initial + (sent ? 1 : 0) && connection.closed
                && !message.contains(PASS) && !message.contains("무료"), name);
            return message;
        }
    }

    public static void main(String[] args) throws Exception {
        URL.setURLStreamHandlerFactory(protocol -> "https".equals(protocol) ? new URLStreamHandler() {
            @Override protected HttpsURLConnection openConnection(URL url) {
                calls++;
                return connection = new FakeConnection(url);
            }
        } : null);
        JSONObject result = Vision.analyze(PICTURE, PASS);
        check("https://millnote-vision-1a50cbdba049.mjdh1936.workers.dev/v3/drawing"
            .equals(connection.getURL().toString()), "relay endpoint");
        check(calls == 1 && connection.closed && !connection.getInstanceFollowRedirects()
            && !connection.getUseCaches() && "POST".equals(connection.getRequestMethod()), "one POST without redirects or caches");
        check(("Bearer " + PASS).equals(connection.getRequestProperty("Authorization")), "relay auth");
        check(connection.getReadTimeout() == 135_000 && connection.getConnectTimeout() == 15_000, "timeouts");
        check(connection.specifiedLength() == connection.sent.size(), "fixed Content-Length");
        JSONObject body = new JSONObject(connection.sent.toString("UTF-8"));
        check(body.length() == 1 && PICTURE.equals(body.getString("image")), "image only");
        check(result.length() == 2 && result.getInt("length") == 120 &&
            "google/gemini-helium".equals(result.getString("_usedModel")),
            "only drawing fields and the confirmed model are returned");
        refused(PICTURE, "", false, "missing access");
        refused(PICTURE, PASS.toUpperCase(java.util.Locale.ROOT), false, "uppercase device token");
        refused("data:image/webp;base64,AAAA", PASS, false, "unsupported data URL");
        refused(PICTURE + "\",{}", PASS, false, "injected JSON");
        refused(PICTURE + "AAAA", PASS, false, "invalid padding");
        for (int status : new int[]{-1, 201, 302, 400, 401, 402, 403, 404, 413, 415, 422, 429, 502, 503, 504}) {
            code = status;
            String message = refused(PICTURE, PASS, true, "no retries or fallback on " + status);
            if (status == 402) check(message.contains("잔액") && message.contains("관리자"), "balance guidance");
            if (status == 429) check(message.contains("요청") && !message.contains("잔액"), "rate limit guidance");
            if (status == -1 || status == 504) check(message.contains("초과") && message.contains("비용"), "timeout cost caution");
            if (status == 401 || status == 403) check(Approval.REQUIRED.equals(message), "invalid access");
        }
        code = 200;
        for (String model : new String[]{"google/gemma-4-31b-it:free", "openrouter/free", "google/gemini-helium:free", "google/gemini-pro", ""}) {
            reply = OK.replace("google/gemini-helium", model);
            refused(PICTURE, PASS, true, "reject wrong model " + model);
        }
        for (Object effort : new Object[]{"low", "high", "MEDIUM", "medium ", true, 1, JSONObject.NULL, null}) {
            reply = new JSONObject(OK).put("reasoning_effort", effort).toString();
            refused(PICTURE, PASS, true, "reject missing or wrong effort " + effort);
        }
        for (String invalid : new String[]{OK.replace("stop", "length"), OK + "extra",
                OK.replace("\"model\"", "\"requested_model\""), OK.replace("\"choices\"", "\"error\":{},\"choices\""),
                OK.replace("\"message\"", "\"error\":{},\"message\""), OK.replace("length", "nonDrawingField"),
                "", "{}", "[]",
                new String(new char[1_048_577]).replace('\0', ' '), OK.substring(0, OK.length()-1)}) {
            reply = invalid;
            refused(PICTURE, PASS, true, "reject invalid, incomplete, excessive or wrong-model response");
        }
        System.out.println("PASS " + tests + " Android relay checks");
    }
}
