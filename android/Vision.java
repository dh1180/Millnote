package com.millnote.vision;

import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import javax.net.ssl.HttpsURLConnection;

/** A drawing-only relay. The bridge cannot choose an endpoint, prompt, model or price. */
final class Vision {
    static final String MODEL = "google/gemma-4-31b-it:free";
    private static final String ENDPOINT =
        "https://millnote-vision-1a50cbdba049.mjdh1936.workers.dev/v1/drawing";
    private static final String PNG = "data:image/png;base64,";
    private static final String JPEG = "data:image/jpeg;base64,";
    private static final int MAX_IMAGE = 18_000_000;
    private static final int MAX_RESPONSE = 1_048_576;

    private Vision() {}
    static final class Failure extends Exception {
        Failure(String message) { super(message); }
    }

    static JSONObject analyze(String image, String access) throws IOException, Failure {
        if (access == null || !access.matches("[0-9A-Fa-f]{64}"))
            throw new Failure("AI 분석을 사용할 수 없는 설치본입니다. 최신 버전으로 업데이트하세요.");
        byte[] body = requestBody(image);
        HttpsURLConnection conn = (HttpsURLConnection) new URL(ENDPOINT).openConnection();
        try {
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(15_000);
            conn.setReadTimeout(100_000);
            conn.setRequestMethod("POST");
            conn.setDoOutput(true);
            conn.setUseCaches(false);
            conn.setRequestProperty("Authorization", "Bearer " + access);
            conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
            conn.setFixedLengthStreamingMode(body.length);
            try (OutputStream out = conn.getOutputStream()) { out.write(body); }
            int code = conn.getResponseCode();
            if (code != 200) throw error(code);
            ByteArrayOutputStream reply = new ByteArrayOutputStream();
            try (InputStream in = conn.getInputStream()) {
                byte[] chunk = new byte[8192];
                int n;
                while ((n = in.read(chunk)) != -1) {
                    if (reply.size() + n > MAX_RESPONSE) throw new Failure("AI 응답이 너무 큽니다.");
                    reply.write(chunk, 0, n);
                }
            }
            return parse(reply.toString("UTF-8"));
        } catch (SocketTimeoutException timeout) {
            throw new Failure("AI 응답 대기 시간이 초과됐습니다. 잠시 후 다시 시도하세요.");
        } finally { conn.disconnect(); }
    }

    // Android's JSON writer can escape every slash in Base64. Validate the complete
    // data URL before writing it literally so long images stay within the relay cap.
    private static byte[] requestBody(String image) throws Failure {
        Failure badImage = new Failure("이미지를 확인하세요. 선명한 PNG 또는 JPG로 다시 시도하세요.");
        if (image == null || image.length() > MAX_IMAGE) throw badImage;
        int start = image.startsWith(PNG) ? PNG.length() : image.startsWith(JPEG) ? JPEG.length() : -1;
        if (start < 0 || image.length() == start || (image.length() - start) % 4 != 0) throw badImage;
        int end = image.length() - (image.endsWith("==") ? 2 : image.endsWith("=") ? 1 : 0);
        for (int i = start; i < end; i++) {
            char c = image.charAt(i);
            if (!(c >= 'A' && c <= 'Z' || c >= 'a' && c <= 'z' || c >= '0' && c <= '9'
                || c == '+' || c == '/')) throw badImage;
        }
        return ("{\"image\":\"" + image + "\"}").getBytes(StandardCharsets.US_ASCII);
    }

    private static JSONObject parse(String reply) throws Failure {
        try {
            JSONObject response = new JSONObject(reply);
            if (!MODEL.equals(response.opt("model")) || response.has("error")) throw new IOException();
            JSONObject choice = response.getJSONArray("choices").getJSONObject(0);
            if (!"stop".equals(choice.opt("finish_reason"))) throw new IOException();
            Object content = choice.getJSONObject("message").get("content");
            if (!(content instanceof String)) throw new IOException();
            JSONObject spec = new JSONObject((String) content);
            spec.remove("_usedModel");
            if (spec.length() == 0) throw new IOException();
            return spec.put("_usedModel", MODEL);
        } catch (Exception e) {
            throw new Failure("고정 모델의 도면 판독 결과를 확인할 수 없습니다. 사양을 직접 입력하거나 다시 시도하세요.");
        }
    }

    private static Failure error(int code) {
        String detail;
        switch (code) {
            case 401: case 403:
                detail = "분석 서비스 인증에 실패했습니다. 앱 업데이트를 확인하세요."; break;
            case 402: case 429:
                detail = "무료 요청 한도에 도달했거나 모델이 혼잡합니다. 잠시 후 다시 시도하세요."; break;
            case 400: case 413: case 415: case 422:
                detail = "이미지 형식이나 크기를 확인하고 도면 영역만 잘라서 다시 시도하세요."; break;
            case 502: case 503: case 504:
                detail = "지금은 무료 분석을 사용할 수 없습니다. 잠시 후 다시 시도하세요."; break;
            default:
                detail = "분석 요청을 처리하지 못했습니다. 잠시 후 다시 시도하세요.";
        }
        return new Failure("AI 분석 오류 " + code + " · " + detail);
    }
}
