package com.millnote.vision;

import org.json.JSONObject;
import org.json.JSONTokener;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import javax.net.ssl.HttpsURLConnection;

/** The WebView can request access or check status. Only the fixed server can grant it. */
final class Approval {
    static final String REQUIRED = "ACCESS_REQUIRED";
    static final String ORIGIN = "https://millnote-vision-1a50cbdba049.mjdh1936.workers.dev";
    private static final long LEASE_MS = 60_000;
    private static final String RETRY = "기기 승인 상태를 확인할 수 없습니다. 인터넷 연결을 확인한 후 다시 시도하세요.";
    private static final String TIMEOUT = "승인 서버 응답이 지연되고 있습니다. 잠시 후 다시 시도하세요.";
    private static final String BAD_REPLY = "승인 서버의 응답을 확인할 수 없습니다. 잠시 후 다시 시도하세요.";

    interface Clock { long now(); }
    interface Credential { String load() throws Exception; }
    static final class Failure extends Exception {
        Failure(String message) { super(message); }
    }

    private final Clock clock;
    private final Credential credential;
    private volatile long expires;
    private volatile String bearer;
    private volatile long generation;

    Approval(Clock clock, Credential credential) {
        this.clock = clock;
        this.credential = credential;
    }

    boolean approved() { return clock.now() < expires; }

    synchronized void invalidate() {
        expires = 0;
        generation++;
    }

    // Never hold a lock while waiting for the network. A concurrent drawing 403
    // invalidates any older, in-flight status response.
    private synchronized void apply(long requestGeneration, long started, String status) throws Failure {
        if (generation != requestGeneration || clock.now() >= started + LEASE_MS)
            throw new Failure(RETRY);
        if ("approved".equals(status)) expires = started + LEASE_MS;
        else invalidate();
    }

    JSONObject analyze(String image) throws Failure, Vision.Failure, IOException {
        return requestAI(image, false, null);
    }

    JSONObject processChat(String message) throws Failure, Vision.Failure, IOException {
        return requestAI(message, true, null);
    }

    JSONObject researchPrice(String message, JSONObject research) throws Failure, Vision.Failure, IOException {
        if (research == null) throw new Failure(Vision.BAD_RESEARCH);
        return requestAI(message, true, research);
    }

    private JSONObject requestAI(String input, boolean chat, JSONObject research) throws Failure, Vision.Failure, IOException {
        if (!approved() || bearer == null) throw new Failure(REQUIRED);
        try {
            JSONObject result = chat ? Vision.processChat(input, bearer, research) : Vision.analyze(input, bearer);
            if (!approved()) throw new Failure(REQUIRED);
            return result;
        } catch (Vision.Failure error) {
            if (REQUIRED.equals(error.getMessage())) invalidate();
            throw error;
        }
    }

    private static String checkedName(Object raw) throws Failure {
        if (raw instanceof String) {
            String input = (String) raw;
            if (StandardCharsets.UTF_8.newEncoder().canEncode(input)
                    && !input.matches("(?s).*[\\x00-\\x1f\\x7f\\u202a-\\u202e\\u2066-\\u2069].*")) {
                String trimmed = input.replaceAll("^[\\p{Z}\\uFEFF ]+|[\\p{Z}\\uFEFF ]+$", "");
                if (!trimmed.isEmpty() && trimmed.length() <= 32) return trimmed;
            }
        }
        throw new Failure("신청자 이름을 1~32자로 입력하세요. 줄바꿈과 제어 문자는 사용할 수 없습니다.");
    }

    // Called exclusively from the access executor, independently of image analysis.
    JSONObject check(boolean submit, Object name) throws Failure {
        final long epoch = generation;
        final long started = clock.now();
        try {
            String applicant = submit ? checkedName(name) : null;
            if (bearer == null) {
                try {
                    String token = credential.load();
                    if (token == null || !token.matches("[0-9a-f]{64}")) throw new IllegalStateException();
                    bearer = token;
                } catch (Exception e) {
                    throw new Failure("기기 인증 정보를 열 수 없습니다. 기기 잠금을 해제한 뒤 다시 시도하세요.");
                }
            }
            JSONObject result = exchange(applicant, bearer);
            apply(epoch, started, result.getString("status"));
            return result;
        } catch (Failure e) {
            invalidate();
            throw e;
        } catch (Exception e) {
            invalidate();
            throw new Failure(RETRY);
        }
    }

    private static JSONObject exchange(String name, String token) throws Exception {
        String path = name == null ? "/v1/access/status" : "/v1/access/request";
        HttpsURLConnection conn = (HttpsURLConnection) new URL(ORIGIN + path).openConnection();
        FutureTask<JSONObject> task = new FutureTask<>(() -> post(conn, name, token));
        Thread thread = new Thread(task, "Millnote-approval-http");
        thread.setDaemon(true);
        thread.start();
        try {
            return task.get(14, TimeUnit.SECONDS);
        } catch (TimeoutException | InterruptedException e) {
            task.cancel(true);
            Thread close = new Thread(conn::disconnect, "Millnote-approval-close");
            close.setDaemon(true);
            close.start();
            if (e instanceof InterruptedException) Thread.currentThread().interrupt();
            throw new Failure(TIMEOUT);
        } catch (ExecutionException e) {
            if (e.getCause() instanceof Failure) throw (Failure)e.getCause();
            if (e.getCause() instanceof SocketTimeoutException) throw new Failure(TIMEOUT);
            throw new Failure(RETRY);
        }
    }

    private static JSONObject post(HttpsURLConnection conn, String name, String token) throws Exception {
        try {
            JSONObject request = new JSONObject();
            if (name != null) request.put("platform", "android").put("name", name);
            byte[] body = request.toString().getBytes(StandardCharsets.UTF_8);
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(5_000);
            conn.setReadTimeout(8_000);
            conn.setRequestMethod("POST");
            conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
            conn.setRequestProperty("Authorization", "Bearer " + token);
            conn.setUseCaches(false);
            conn.setDoOutput(true);
            conn.setFixedLengthStreamingMode(body.length);
            try (OutputStream out = conn.getOutputStream()) { out.write(body); }
            int code = conn.getResponseCode();
            if (code == 429) throw new Failure("승인 확인 요청이 많습니다. 잠시 후 다시 시도하세요.");
            if (code == 400 && name != null) throw new Failure("신청자 이름을 확인한 뒤 다시 신청하세요.");
            if (code == 401 || code == 403) throw new Failure("기기 인증이 거부됐습니다. 관리자에게 문의하세요.");
            if (code != 200) throw new Failure(RETRY);
            ByteArrayOutputStream response = new ByteArrayOutputStream();
            try (InputStream in = conn.getInputStream()) {
                byte[] buffer = new byte[512];
                int n;
                while ((n = in.read(buffer)) != -1) {
                    if (response.size() + n > 2048) throw new Failure(BAD_REPLY);
                    response.write(buffer, 0, n);
                }
            }
            return clean(response.toString("UTF-8"));
        } finally { conn.disconnect(); }
    }

    private static JSONObject clean(String content) throws Failure {
        try {
            JSONTokener reader = new JSONTokener(content);
            Object decoded = reader.nextValue();
            if (!(decoded instanceof JSONObject) || reader.nextClean()!=0) throw new Failure(BAD_REPLY);
            JSONObject raw = (JSONObject) decoded;
            Object state = raw.get("status"), code = raw.get("code");
            if (raw.has("error") || !(state instanceof String) || !(code instanceof String)
                || !((String) state).matches("new|pending|approved|rejected|revoked")
                || !((String) code).matches("[A-F0-9]{12}")) throw new Failure(BAD_REPLY);
            Object applicant = raw.get("name");
            if ("new".equals(state) && !"".equals(applicant)) throw new Failure(BAD_REPLY);
            String name = "new".equals(state) ? "" : checkedName(applicant);
            return new JSONObject().put("status", state).put("code", code).put("name", name);
        } catch (Exception e) { throw new Failure(BAD_REPLY); }
    }
}
