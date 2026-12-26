# Millnote 1.4

Windows와 Android에서 3축 MCT 가공 견적을 작성합니다. 한 견적에 도면을 최대 20장까지 추가하고, 부품별 수량과 단가를 조정한 뒤 합계를 PDF로 내보낼 수 있습니다.

## 실행 환경

| 항목 | Windows | Android |
|---|---|---|
| 실행 | Windows 10/11 x64에서 배포 ZIP 전체를 풀고 `Millnote.exe` 실행 | Android 8.0(API 26) 이상에서 `Millnote-1.4.apk` 설치 |
| 필수 구성 | .NET Framework 4.8과 [Microsoft Edge WebView2 런타임](https://developer.microsoft.com/microsoft-edge/webview2/) | 최신 Android System WebView |
| 도면 입력 | 파일 선택, Ctrl+O, 끌어놓기, Ctrl+V | 사진 또는 파일 선택 |
| 사양 입력 | Windows 영어·한국어 OCR, 직접 입력, 선택적 AI 분석 | 직접 입력 또는 선택적 AI 분석 |
| PDF 출력 | 저장 위치 선택 | 시스템 인쇄 창에서 **PDF로 저장** 선택 |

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
- **AI 분석**을 승인하면 화면의 도면 이미지를 전송합니다. 원본 DWG 파일과 선택하지 않은 PDF 페이지를 보내지 않습니다.

**파일 제한**은 PDF와 DWG가 파일당 Windows 16 MB, Android 12 MB입니다. 이미지는 장당 20 MB, 4,800만 픽셀입니다. 앱에서 변환·인코딩한 이미지 데이터의 합계는 Android에서 3,200만 자, Windows에서 1억 자까지입니다. 원본 파일 크기의 합과 다르므로 용량을 초과하면 도면 여백을 잘라내거나 여러 견적으로 나누세요.

보관함에는 도면 사본도 들어갑니다. Windows에서는 `%LOCALAPPDATA%\Millnote\quotes`에 평문으로, Android에서는 앱 전용 저장 공간에 보관합니다. 두 기기 사이에 자동으로 동기화되지는 않습니다. 내장 예제의 도면과 사양은 설명용입니다. 예제와 파일 내용이 완전히 같으면 미리 입력한 예제 사양을 불러옵니다.

## OpenRouter 연결

- **설정**에서 OpenRouter API 키를 등록합니다. 기본값은 [무료 자동 선택](https://openrouter.ai/docs/guides/routing/routers/free-models-router)(`openrouter/free`)입니다. 이미지 입력과 JSON 출력을 지원하는 무료 모델을 요청마다 선택하므로 도면마다 다른 업체가 처리할 수 있습니다. 응답에 실제 모델 ID가 있으면 검토 화면에 표시합니다.
- 이전 버전의 Gemini Neon 등 유료 모델 설정은 실행 시 무료 자동 선택으로 전환됩니다. 직접 지정하려면 **무료 모델 직접 지정**에서 `제공사/모델명:free` 형식의 지원 모델을 입력하세요. [무료 모델 목록](https://openrouter.ai/models?max_price=0)에서 이미지 입력과 JSON 출력 지원 여부를 확인하세요. 입력·출력·이미지·요청 가격의 상한을 모두 0으로 지정하며, 무료 모델을 이용할 수 없으면 유료 전환 없이 분석을 중단합니다.
- 키는 실행 중에만 유지하거나, 보관을 선택하면 Windows DPAPI 또는 Android Keystore를 사용해 암호화합니다. 앱에서 키를 지우면 해당 기기의 저장분만 삭제됩니다.
- 저장 후 **설정 → 연결 및 이미지 인식 테스트**를 누르면 자체 생성한 합성 이미지 1장으로 재질과 치수 3개를 점검합니다. 이때 현재 도면은 보내지 않습니다.
- **AI 분석**으로 현재 도면을 검토합니다. 여러 장을 검토하려면 **일괄 분석**에서 원하는 도면만 골라 **선택 도면 전송**을 누르세요. 한 장씩 차례대로 전송하며, 각 결과에서 필요한 값만 적용하거나 **건너뛰기**로 다음 도면을 검토할 수 있습니다. 닫기나 취소를 누르면 남은 도면은 전송하지 않습니다. 견적 계산은 기기 안에서 실행합니다.
- 전송을 승인한 이미지는 OpenRouter와 모델 제공사에 전달됩니다. 외부 반출이 허용된 도면에만 사용하세요. 연결 테스트와 도면 분석은 한 장마다 1회씩 요청합니다. [무료 사용 한도](https://openrouter.ai/docs/api/reference/limits)와 모델 제공 상황에 따라 이용이 제한될 수 있습니다. 한도에 걸리면 나중에 다시 시도하거나 직접 입력하세요.
- 키나 고객 도면을 이슈·PR·로그에 붙여넣지 마세요. 키 관리는 [OpenRouter 설정](https://openrouter.ai/settings/keys)에서 할 수 있습니다.

## 빌드 및 테스트

### Windows

Windows x64, PowerShell 7, Windows 10/11 SDK의 UnionMetadata, .NET Framework 4.8, WebView2 Runtime을 준비합니다. [Microsoft.Web.WebView2 1.0.2903.40](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.2903.40)을 푼 SDK 루트를 지정합니다. JS 테스트에는 Node.js 20 이상이 필요합니다.

```powershell
$sdk = "C:\SDK\Microsoft.Web.WebView2.1.0.2903.40"
./build.ps1 -Sdk $sdk
node --test extract.test.js pricing.test.js dwg.test.js
foreach ($suite in "RouterTests","RouterProbeTests") {
  & "$env:SystemRoot\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /codepage:65001 /out:$suite.exe /r:System.Web.Extensions.dll /r:System.Drawing.dll /r:System.Net.Http.dll Router.cs RouterProbe.cs "$suite.cs"
  if ($LASTEXITCODE) { throw "컴파일 실패" }
  & ".\$suite.exe"
  if ($LASTEXITCODE) { throw "테스트 실패" }
}
./build.ps1 -Test -Sdk $sdk
```

배포할 파일은 `Millnote` 폴더의 실행 파일과 DLL 3개입니다. 테스트 빌드는 `preview` 아래 별도 프로필을 사용합니다. 테스트에서는 무료 모델 전환과 유료 요청 차단, 모의 응답과 로컬 OCR, 키 보관·삭제, 단가 역산, PDF 페이지 선택·출력, DWG 미리보기와 원본 저장·복원을 검사합니다. 인증이 필요한 외부 API 호출은 자동화 테스트에 포함하지 않습니다.

### Android

Windows에서 PowerShell 7, JDK 17, Android SDK Platform 35, Android SDK Build-Tools 35.0.0을 준비한 뒤 저장소 루트에서 실행합니다.

```powershell
pwsh -File .\android\build.ps1
```

서명된 APK는 `android/out/Millnote-1.4.apk`에 생성됩니다. `android/private`의 로컬 서명 키와 인증 정보는 저장소나 배포 파일에 포함하지 마세요. 기존 앱을 업데이트하려면 동일한 서명 키가 필요하므로 안전한 별도 위치에 백업하세요.
