package com.millnote.vision;

import org.json.JSONObject;
import org.json.JSONTokener;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import javax.net.ssl.HttpsURLConnection;

/** Fixed drawing and process endpoints. Provider settings stay on the relay. */
final class Vision {
    static final String MODEL = "google/gemini-helium";
    static final String REASONING_EFFORT = "medium";
    private static final String ENDPOINT = Approval.ORIGIN + "/v3/drawing";
    private static final String PROCESS_ENDPOINT = Approval.ORIGIN + "/v3/process";
    static final String BAD_RESEARCH = "단가 조사에 필요한 재질과 수량, 치수를 확인하세요.";
    private static final String[] RESEARCH_FIELDS = {
        "material","qty","length","width","height","barDiameter","tolerance","ra"
    };
    private static final String PNG = "data:image/png;base64,";
    private static final String JPEG = "data:image/jpeg;base64,";
    private static final int MAX_IMAGE = 18_000_000;
    private static final int MAX_RESPONSE = 1_048_576;
    private static final String[] DRAWING_FIELDS = {
        "material", "length", "width", "height", "holes", "slots", "pockets", "taps",
        "tolerance", "ra", "boss", "cross", "curved", "faces", "jig", "note"
    };

    private Vision() {}
    static final class Failure extends Exception {
        Failure(String message) { super(message); }
    }

    static JSONObject analyze(String image, String access) throws IOException, Failure {
        return send(image, access, false, null);
    }

    static JSONObject processChat(String message, String access, JSONObject research) throws IOException, Failure {
        return send(message, access, true, research);
    }

    private static JSONObject send(String input, String access, boolean chat, JSONObject research) throws IOException, Failure {
        if (access == null || !access.matches("[0-9a-f]{64}"))
            throw new Failure(Approval.REQUIRED);
        byte[] body = chat ? processBody(input, research) : requestBody(input);
        HttpsURLConnection conn = (HttpsURLConnection) new URL(chat ? PROCESS_ENDPOINT : ENDPOINT).openConnection();
        try {
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(15_000);
            conn.setReadTimeout(135_000);
            conn.setRequestMethod("POST");
            conn.setDoOutput(true);
            conn.setUseCaches(false);
            conn.setRequestProperty("Authorization", "Bearer " + access);
            conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
            conn.setFixedLengthStreamingMode(body.length);
            try (OutputStream out = conn.getOutputStream()) { out.write(body); }
            int code = conn.getResponseCode();
            if (code != 200) throw error(code, chat);
            ByteArrayOutputStream reply = new ByteArrayOutputStream();
            try (InputStream in = conn.getInputStream()) {
                byte[] chunk = new byte[8192];
                int n;
                while ((n = in.read(chunk)) != -1) {
                    if (reply.size() + n > (chat ? 8192 : MAX_RESPONSE)) throw new Failure("AI 응답이 너무 큽니다.");
                    reply.write(chunk, 0, n);
                }
            }
            return chat ? parseProcess(reply.toString("UTF-8"), research != null) : parse(reply.toString("UTF-8"));
        } catch (SocketTimeoutException timeout) {
            throw new Failure((chat ? "공정 채팅" : "분석") + " 응답 대기 시간이 초과됐습니다. 다시 요청하면 별도 비용이 발생할 수 있습니다.");
        } finally { conn.disconnect(); }
    }

    private static byte[] processBody(String message, JSONObject research) throws Failure {
        if (message == null || message.length() > 400 || message.matches("[\\s\\p{Z}\\uFEFF]*")
            || !StandardCharsets.UTF_8.newEncoder().canEncode(message))
            throw new Failure("공정 요청을 1~400자로 입력하세요.");
        try {
            JSONObject body = new JSONObject().put("message",message);
            if (research != null) {
                if (research.length() != RESEARCH_FIELDS.length) throw new IOException();
                JSONObject clean = new JSONObject();
                for (String field : RESEARCH_FIELDS) {
                    Object value = research.get(field);
                    if (value != JSONObject.NULL && ("material".equals(field) ? !(value instanceof String)
                        : !(value instanceof Number) || !Double.isFinite(((Number)value).doubleValue())))
                        throw new IOException();
                    clean.put(field, value);
                }
                body.put("research",clean);
            }
            return body.toString().getBytes(StandardCharsets.UTF_8);
        } catch (Exception e) { throw new Failure(BAD_RESEARCH); }
    }

    private static boolean validSource(String value) throws Exception {
        if (value.isEmpty()) return true;
        if (value.length() > 350 || !value.regionMatches(true,0,"https://",0,8)) return false;
        URI uri = new URI(value);
        return uri.getHost()!=null && uri.getRawUserInfo()==null;
    }

    private static JSONObject parseProcess(String text, boolean researching) throws Failure {
        try {
            JSONObject response = readObject(text);
            Object action = response.get("action"), name = response.get("name"), price = response.get("price");
            Object basis = response.get("basis"), reply = response.get("reply");
            if (response.has("error") || !((researching ? "estimate" : "add").equals(action) || "clarify".equals(action))
                || !(name instanceof String) || ((String) name).length() > 32
                || (!"clarify".equals(action) && ((String) name).matches("[\\s\\p{Z}\\uFEFF]*"))
                || !(reply instanceof String) || ((String) reply).length() > 300
                || !(basis == JSONObject.NULL || "unit".equals(basis) || "order".equals(basis)))
                throw new IOException();
            if (price != JSONObject.NULL && (!(price instanceof Integer || price instanceof Long)
                || ((Number)price).longValue() < 0 || ((Number)price).longValue() > 1_000_000_000))
                throw new IOException();
            JSONObject result = new JSONObject().put("action", action).put("name", name)
                .put("price", price).put("basis", basis).put("reply", reply);
            if ("estimate".equals(action)) {
                Object source = response.get("source"), searched = response.get("searched");
                if (response.length()!=7 || price==JSONObject.NULL || ((Number)price).longValue()<1
                    || basis==JSONObject.NULL || !((String)reply).matches("(?s).*[가-힣].*")
                    || !(source instanceof String) || !validSource((String)source) || !(searched instanceof Boolean))
                    throw new IOException();
                result.put("source",source).put("searched",searched);
            } else if (researching && response.length()!=5) throw new IOException();
            return result;
        } catch (Exception e) {
            throw new Failure("공정 채팅 응답을 확인할 수 없어 견적을 변경하지 않았습니다.");
        }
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

    private static JSONObject readObject(String text) throws Exception {
        JSONTokener reader = new JSONTokener(text);
        Object value = reader.nextValue();
        if (!(value instanceof JSONObject) || reader.nextClean() != 0) throw new IOException();
        return (JSONObject) value;
    }

    private static JSONObject parse(String reply) throws Failure {
        try {
            JSONObject response = readObject(reply);
            // Confirm the relay's requested effort independently of the generated content.
            if (!MODEL.equals(response.opt("model")) || !REASONING_EFFORT.equals(response.opt("reasoning_effort"))
                    || response.has("error")) throw new IOException();
            JSONObject choice = response.getJSONArray("choices").getJSONObject(0);
            if (choice.has("error") || !"stop".equals(choice.opt("finish_reason"))) throw new IOException();
            Object content = choice.getJSONObject("message").get("content");
            if (!(content instanceof String)) throw new IOException();
            JSONObject generated = readObject((String) content);
            JSONObject spec = new JSONObject();
            for (String field : DRAWING_FIELDS) {
                if (!generated.isNull(field)) spec.put(field, generated.get(field));
            }
            if (spec.length() == 0) throw new IOException();
            return spec.put("_usedModel", MODEL);
        } catch (Exception e) {
            throw new Failure("Gemini Helium의 모델 설정 또는 분석 결과를 확인할 수 없어 사양을 적용하지 않았습니다.");
        }
    }

    private static Failure error(int code, boolean chat) {
        String detail;
        switch (code) {
            case 401: case 403:
                return new Failure(Approval.REQUIRED);
            case 402:
                detail = "OpenRouter 잔액이 부족하거나 결제 한도에 도달했습니다. 관리자에게 문의하세요."; break;
            case 429:
                detail = "분석 요청 한도에 도달했거나 모델이 혼잡합니다. 잠시 후 다시 시도하세요."; break;
            case 400: case 413: case 415:
                detail = chat ? "공정 요청을 1~400자로 입력하세요." : "도면 형식과 이미지 크기를 확인하세요."; break;
            case 422:
                detail = chat ? "공정 이름과 금액 기준을 확인하세요." : "도면 사양을 읽지 못했습니다. 더 선명한 도면을 사용하세요."; break;
            case 404: case 503:
                detail = "지금 Gemini Helium을 사용할 수 없습니다. 관리자에게 문의하세요."; break;
            case 502:
                detail = "Gemini Helium의 분석 결과를 확인할 수 없습니다. 관리자에게 문의하세요."; break;
            case 504:
                detail = "Gemini Helium 응답 시간이 초과됐습니다. 다시 요청하면 별도 비용이 발생할 수 있습니다."; break;
            default:
                detail = "분석 요청을 처리하지 못했습니다. 잠시 후 다시 시도하세요.";
        }
        return new Failure((chat ? "공정 채팅 오류 " : "AI 분석 오류 ") + code + " · " + detail);
    }
}
