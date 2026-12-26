# Millnote 1.7

Windows와 Android에서 소재비와 선반·밀링·셋업 등 공정별 금액을 계산합니다. 한 견적에 도면을 최대 20장까지 추가하고, 부품별 수량과 단가를 조정한 뒤 합계를 PDF로 내보낼 수 있습니다.

## 실행 환경

| 항목 | Windows | Android |
|---|---|---|
| 실행 | Windows 10/11 x64에서 배포 ZIP 전체를 풀고 `Millnote.exe` 실행 | Android 8.0(API 26) 이상에서 `Millnote-1.7.apk` 설치 |
| 필수 구성 | .NET Framework 4.8과 [Microsoft Edge WebView2 런타임](https://developer.microsoft.com/microsoft-edge/webview2/) | 최신 Android System WebView |
| 도면 입력 | 파일 선택, Ctrl+O, 끌어놓기, Ctrl+V | 사진 또는 파일 선택 |
| 사양 입력 | Windows 영어·한국어 OCR, 직접 입력, 선택적 AI 분석 | 직접 입력 또는 선택적 AI 분석 |
| PDF 출력 | 저장 위치 선택 | 시스템 인쇄 창에서 **PDF로 저장** 선택 |

**Android 기존 사용자**는 1.5 또는 1.6을 삭제하지 않고 1.7을 덮어 설치하세요. 세 버전은 앱 ID `com.millnote.vision`과 서명이 같습니다. 1.4 보관함은 자동 이전되지 않습니다. 기존 기록이 필요하면 이전 앱을 삭제하지 마세요.

## 처음 사용하기

1. 인터넷에 연결하고 앱을 실행하세요. 이름 또는 별명을 적고 **사용 신청**을 누릅니다. 기기마다 한 번 신청합니다.
2. 관리자에게 화면에 표시된 **12자리 기기 코드**를 별도로 알려주세요. 이름은 본인 확인 수단으로 쓰지 않습니다.
3. 관리자는 운영 서버의 `/admin`에서 전용 키로 로그인합니다. **새로고침**을 누르고 요청의 이름, 운영체제, 기기 코드를 대조한 뒤 **승인**합니다. 관리자 본인의 앱도 처음에는 승인이 필요합니다.
4. 승인되면 견적 화면이 열립니다. 바로 확인하려면 **승인 상태 확인**을 누르세요. 사용 중에는 **설정**에서 기기 코드를 다시 볼 수 있습니다.
5. 관리자는 **거절**, **승인 해제**, **다시 승인**을 할 수 있습니다. 같은 기기에서 신청을 반복해도 기존 결정은 바뀌지 않습니다. 관리자 키를 가진 사람은 동일한 권한을 가지므로 설치 파일과 함께 배포하지 마세요.

승인은 Android 앱 설치와 Windows 사용자 프로필 단위로 적용됩니다. 앱 데이터 초기화나 다른 기기에서는 새 신청이 필요합니다. 도면과 보관함은 승인 서버에 보내지 않습니다. 신청자 이름, 운영체제, 인증값의 해시와 표시용 코드, 상태, 등록·변경 시각과 버전을 보관합니다.

앱을 시작하거나 다시 열 때 승인 여부를 확인합니다. 대기·사용 중에는 화면이 활성화된 동안 약 25초 간격으로 확인합니다. 통신 실패, 승인 해제, 유효 시간 만료 시 화면이 잠깁니다. 앱 내부 기능도 60초 안에 승인이 갱신되어야 사용할 수 있습니다. 도면 분석은 서버가 매 요청마다 권한을 확인합니다. 기존 기기의 저장 파일을 지우지 않으며, 이미 배포된 1.6 이하의 로컬 기능과 앱 밖으로 저장한 파일은 원격 차단 대상에 포함되지 않습니다. 예전 공용 인증값으로는 AI 중계를 사용할 수 없습니다.

## 공정별 예상 견적

1. **예제 도면 → 3. 플랜지 축**을 선택해 소재비·선반·밀링/MCT·셋업 및 프로그램으로 구분된 견적을 볼 수 있습니다. 휴대폰에서는 총액 옆의 **공정별 금액**을 누르세요.
2. **자동 구분**은 환봉 지름이 있고 폭과 높이가 같을 때 외형과 단차 보스를 선반으로 분류합니다. 홀·홈 등 추가 형상은 밀링으로 분류합니다. 그 외에는 밀링으로 시작합니다. 자동 분류는 입력값에 따른 가정입니다. 축 도면을 올렸어도 환봉 지름을 입력하지 않았다면 가공 방식을 직접 확인하세요.
3. 실제 공정에 맞게 **선반**, **밀링 / MCT**, **선반 + 밀링** 중에서 선택하세요. **공정 세부 설정**에서 복합 가공의 선반 비중과 공정별 설명을 바꿀 수 있습니다. 비워 두면 자동값이 적용됩니다. **세부 가공비**를 펼치면 각 작업의 금액이 나옵니다.
4. 가공 방식과 비중은 기존 총 가공비를 나누는 데 사용합니다. 총액을 변경하려면 **단가 설정**에서 실제 개당 가공 시간과 시간당 가공비를 입력하세요. 공정별 금액은 현재 품목의 발주 수량 전체, VAT 별도 기준입니다. 셋업은 품목마다 한 번만 포함됩니다.
5. **±20% 가정**은 예상 범위를 화면과 견적서에 표시합니다. 업체 견적이 보장하는 상·하한이 아닙니다. 수량별 비교 표의 범위는 별도로 켤 수 있습니다.
6. 도면 여러 장을 추가하면 **합계 보기**에서 전체 공정별 금액을 볼 수 있습니다. 통합 PDF에는 품목별 견적 요약과 도면별 공정 내역이 차례로 출력됩니다. 가공 방식과 세부 설정은 도면별로 저장됩니다.

## 여러 도면으로 견적 작성

1. **도면 추가**에서 PDF·DWG·PNG·JPG·WEBP·BMP 파일을 함께 선택할 수 있습니다. 시작 화면의 예제를 편집하거나 저장하지 않은 상태에서 도면을 추가하면 예제가 견적에서 자동으로 빠집니다.
2. **이미지 한 장, PDF 한 쪽, DWG 한 파일을 각각 한 품목**으로 계산합니다. 같은 부품의 여러 투상도를 각각 추가하면 별도 품목으로 집계됩니다. 같은 부품을 여러 개 주문할 때는 도면 한 장을 넣고 발주 수량을 바꾸세요.
3. 목록에서 도면을 선택하고 **가공 사양**을 확인합니다. Windows에서는 **인식 내역**에서 OCR 원문과 자동 입력값을 대조합니다. 희미한 치수선과 여러 투상도는 오독할 수 있습니다. Android에서는 사양을 직접 입력하거나 **AI 분석**을 사용합니다.
4. 일반 홀·탭·장공은 중복 집계하지 않습니다. 확인하지 않은 형상은 0개, 셋업은 1방향, 공차는 ±0.1mm, Ra는 3.2µm가 초깃값입니다. 실제 도면과 다른 부분은 수정하세요.
5. 각 도면의 수량과 VAT 포함 여부를 정합니다. **단가 설정**에서 시간당 가공비, 원가 가산율, 환봉 지름을 조정합니다. 소재비·셋업비·가공 시간은 직접 입력한 값이 자동 계산보다 우선합니다. **업체 단가 보정**에서 동일한 사양·수량으로 받은 해당 품목의 공급가액 합계(VAT·배송비 제외)를 입력하면 시간당 가공비를 역산합니다. [가격 출처와 계산식](RATES.md)을 확인하세요.
6. **합계 보기**에서 품목별 금액과 전체 합계를 확인합니다. 모든 품목의 필수 입력을 마치면 **전체 저장**으로 견적을 **보관함**에 기록하거나 **통합 견적서 PDF**로 묶어서 출력할 수 있습니다. 저장할 때마다 새 기록이 생성됩니다. Windows의 저장 단축키는 Ctrl+S입니다.

### PDF 및 DWG 사용법

- **PDF**는 기기에서 이미지로 변환합니다. 한 쪽짜리는 바로 추가합니다. 여러 쪽일 때는 미리보기를 넘겨 보고 **현재 쪽만**, **전체** 또는 원하는 범위(예시 `1, 3-5`)를 선택하세요. 중복 번호는 한 번만 처리합니다. 건너뛰면 다음 파일로 넘어갑니다. 암호가 걸린 PDF는 암호 없이 열 수 있는 사본이 필요합니다.
- **DWG**는 파일에 포함된 PNG 또는 BMP 미리보기를 사용합니다. CAD 객체, 레이어, 모델 공간에서 정밀 치수를 읽지는 않습니다. 미리보기가 작거나 오래됐을 수 있으므로 원본과 대조하세요. 인식 가능한 미리보기가 없어도 DWG를 첨부하고 사양을 입력할 수 있습니다.
- 같은 품목에 더 선명한 도면을 붙이려면 **PDF·이미지 연결**로 PDF 한 쪽 또는 이미지를 선택하세요. 품목 수와 입력한 사양은 유지됩니다. Windows에서는 인식한 재질과 외형 치수를 비어 있는 칸에만 채웁니다.
- **저장**하면 DWG 원본도 기기에 보관합니다. 해당 품목의 **원본 저장**으로 다시 내보낼 수 있습니다. 견적을 삭제하면 보관함 안의 DWG 사본도 삭제됩니다. PDF는 선택한 페이지의 이미지만 보관합니다.
- **AI 분석**을 누르면 현재 품목의 도면 이미지를 전송합니다. 확대해도 판독 대상은 도면 전체입니다. 원본 DWG 파일과 선택하지 않은 PDF 페이지를 보내지 않습니다.

**파일 제한**은 PDF와 DWG가 파일당 Windows 16 MB, Android 12 MB입니다. 이미지는 장당 20 MB, 4,800만 픽셀입니다. 앱에서 변환·인코딩한 이미지 데이터의 합계는 Android에서 3,200만 자, Windows에서 1억 자까지입니다. 원본 파일 크기의 합과 다르므로 용량을 초과하면 도면 여백을 잘라내거나 여러 견적으로 나누세요.

보관함에는 도면 사본도 들어갑니다. Windows에서는 `%LOCALAPPDATA%\Millnote\quotes`에 평문으로, Android에서는 앱 전용 저장 공간에 보관합니다. 두 기기 사이에 자동으로 동기화되지는 않습니다. 내장 예제의 도면과 사양은 설명용입니다. 예제와 파일 내용이 완전히 같으면 미리 입력한 예제 사양을 불러옵니다.

## 도면 확대와 이동

도면 위에서 두 손가락을 벌려 확대하거나 오므려 축소합니다. 배율은 100~1,000%입니다. 확대 상태에서 한 손가락으로 도면을 이동할 수 있습니다. 배율 숫자를 누르면 원래 크기와 위치로 돌아옵니다. PC에서는 Ctrl과 마우스 휠, 드래그 또는 화면의 확대·축소 버튼을 사용하세요.

## AI 분석

1. 도면을 불러오고 **AI 분석**을 누르면 바로 판독합니다. 사용자 키 입력이나 모델 설정은 필요 없습니다. 외부 전송이 허용된 도면만 사용하세요. 선택한 이미지는 Cloudflare의 Millnote 중계 서버를 거쳐 OpenRouter와 모델 제공사로 전송됩니다. 견적 계산과 저장은 기기에서 처리합니다.
2. **AI 분석 결과 확인**에서 원본과 대조한 항목만 선택하고 **선택한 값 적용**을 누르세요. 수량, 시간당 단가, 마감비는 자동 판독으로 바뀌지 않습니다.
3. **일괄 분석**에서는 분석할 품목을 고르고 **선택 도면 전송**을 누릅니다. 한 장씩 결과를 적용하거나 건너뛸 수 있습니다. 창을 닫거나 오류가 발생하면 남은 요청을 중단합니다.
4. **설정 → 연결 및 이미지 인식 테스트**에서는 합성 도면 한 장으로 SUS304와 120 × 12 × 8 mm를 확인합니다. 현재 작업 중인 도면은 보내지 않습니다.

[Google Gemma 4 31B 무료 모델](https://openrouter.ai/google/gemma-4-31b-it:free) 하나를 사용합니다. 자동 전환과 유료 요청을 막고 온도를 0으로 설정해도 출력은 달라질 수 있습니다. [무료 한도](https://openrouter.ai/docs/api/reference/limits)는 이 배포본의 사용자들이 공유합니다. 429 오류가 뜨면 나중에 다시 시도하거나 사양을 직접 입력하세요.

## 운영 및 빌드 설정

- [중계 서버 코드](worker/worker.mjs)는 `POST /v1/drawing`에서 PNG 또는 JPEG 이미지 데이터 URL 하나만 받습니다. 모델과 프롬프트는 서버가 결정합니다. OpenRouter의 요청·이미지·입력·출력 요금 상한은 모두 0입니다.
- Cloudflare Workers에서 `worker/worker.mjs`를 진입점으로 `access.mjs`와 `admin.mjs`를 함께 배포합니다. D1에 [스키마](worker/schema.sql)를 적용하고 `DB`로 연결합니다. 상태 변경과 조회는 같은 기본 데이터베이스에서 수행합니다.
- `OPENROUTER_API_KEY`는 Worker 비밀값으로 설정하세요. `LIMIT`와 `GATE`는 서로 다른 네임스페이스에 각각 60초당 20회의 속도 제한을 설정합니다. 전자는 AI 호출 전체에, 후자는 기기별 상태 확인·분석과 IP별 신청·인증 실패에 사용합니다.
- 관리자 키는 안전한 난수 32바이트를 소문자 64자리 16진수로 변환한 값입니다. 원본은 관리자만 보관하고 `ADMIN_HASH`에는 UTF-8 문자열 `millnote-admin:v1:` 뒤에 키를 공백 없이 이어 붙인 값의 SHA-256 해시를 소문자 16진수로 넣습니다. 유출 또는 분실 시 새 키를 만들고 서버의 해시를 교체하세요. 기존 기기별 승인 내역은 유지됩니다.
- 앱의 기기 인증값은 첫 실행 시 생성하며 Android Keystore 또는 Windows DPAPI로 보호합니다. `POST /v1/access/request`는 최초 신청만 등록하며 `POST /v1/access/status`는 등록 내역을 조회합니다. 관리자 전용 `POST /v1/admin/list`와 `POST /v1/admin/decide`는 별도 인증을 사용합니다. 모든 인증값은 HTTPS Authorization 헤더로만 전송합니다.
- `GET /health`는 바인딩 구성만 확인합니다. 운영 주소를 바꾸면 `Access.cs`와 `android/Approval.java`의 주소를 함께 변경하세요. 앱에 관리자·OpenRouter 키를 포함하거나 로그, 저장소에 인증값, 서명 파일, 사용자 도면을 남기지 마세요.

## 빌드 및 테스트

### Windows

Windows x64, PowerShell 7, Windows 10/11 SDK의 UnionMetadata, .NET Framework 4.8, WebView2 Runtime을 준비합니다. [Microsoft.Web.WebView2 1.0.2903.40](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.2903.40)을 푼 SDK 루트를 지정합니다. JS 테스트에는 Node.js 24 이상이 필요합니다.

```powershell
$sdk = "C:\SDK\Microsoft.Web.WebView2.1.0.2903.40"
./build.ps1 -Sdk $sdk
node --test extract.test.js pricing.test.js dwg.test.js zoom.test.js worker/worker.test.mjs worker/access.test.mjs
foreach ($suite in "RouterTests","RouterProbeTests","AccessTests") {
  & "$env:SystemRoot\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /codepage:65001 /out:$suite.exe /r:System.Web.Extensions.dll /r:System.Drawing.dll /r:System.Net.Http.dll /r:System.Security.dll Access.cs Router.cs RouterProbe.cs "$suite.cs"
  if ($LASTEXITCODE) { throw "컴파일 실패" }
  & ".\$suite.exe"
  if ($LASTEXITCODE) { throw "테스트 실패" }
}
./build.ps1 -Test -Sdk $sdk
```

배포할 파일은 `Millnote` 폴더의 실행 파일과 DLL 3개입니다. 테스트 빌드는 `preview` 아래 별도 프로필을 사용하며 모의 승인으로 동작합니다. 배포 대상에서 제외하세요. 테스트에서는 고정 모델과 판독 결과 검토, 모의 응답과 로컬 OCR, 단가 역산, PDF 페이지 선택·출력, DWG 미리보기와 원본 저장·복원을 검사합니다. 인증이 필요한 외부 API 호출은 자동화 테스트에 포함하지 않습니다.

### Android

Windows에서 PowerShell 7, JDK 17, Android SDK Platform 35, Android SDK Build-Tools 35.0.0을 준비한 뒤 저장소 루트에서 실행합니다.

```powershell
pwsh -File .\android\build.ps1
```

서명된 APK는 `android/out/Millnote-1.7.apk`에 생성됩니다. 기본 설정은 `android/private/vision`에서 Windows 사용자별 서명 프로필을 만듭니다. 기존 1.5 또는 1.6 설치본을 업데이트하려면 같은 서명 키가 필요합니다. PKCS#12 파일이 있으면 아래 명령으로 지정하고 암호를 입력하세요. 키 별칭은 `millnote`입니다.

```powershell
pwsh -File .\android\build.ps1 -Keystore "D:\secure\Millnote-Vision.p12"
```

네트워크 모의 테스트는 JDK 17, `org.json:json:20250517` JAR을 사용합니다.

```powershell
$platform = "$env:ANDROID_HOME\platforms\android-35\android.jar"
javac -encoding UTF-8 -cp "json.jar;$platform" -d test-classes android/Vision.java android/Approval.java android/DeviceToken.java android/VisionTests.java android/ApprovalTests.java
java -cp "test-classes;json.jar;$platform" com.millnote.vision.VisionTests
java -cp "test-classes;json.jar;$platform" com.millnote.vision.ApprovalTests
```
