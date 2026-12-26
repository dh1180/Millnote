# Millnote 1.1

Windows용 3축 MCT 가공 견적 도구입니다. 도면에서 재질과 치수를 읽고 가공 형상을 검토한 뒤 수량별 공급가액을 계산합니다. 도면과 견적은 로컬에 저장합니다.

## 실행과 견적 작성

1. Windows 10/11 x64에서 배포 ZIP을 모두 풀고 같은 폴더의 `Millnote.exe`를 실행합니다. .NET Framework 4.8과 [Microsoft Edge WebView2 런타임](https://developer.microsoft.com/microsoft-edge/webview2/)이 필요합니다.
2. **도면 불러오기** 또는 Ctrl+O, 끌어놓기, 이미지 붙여넣기(Ctrl+V)로 PNG·JPG·WEBP·BMP 한 장을 엽니다. 최대 20MB, 4,800만 픽셀입니다. PDF·CAD는 해당 뷰를 이미지로 내보내세요.
3. **인식 내역**에서 OCR 원문과 자동 입력값을 대조합니다. Windows 영어 또는 한국어 OCR을 사용하며 희미한 치수선이나 복수 투상도는 오독할 수 있습니다. 불명확한 수치는 직접 입력합니다. Ctrl+휠로 확대할 수 있습니다.
4. 일반 홀·탭·장공은 중복 집계하지 않습니다. 확인하지 않은 형상은 0개, 셋업은 1방향, 공차는 ±0.1mm, Ra는 3.2µm가 초깃값입니다. 실제 도면과 다른 부분은 수정하세요.
5. **단가 설정**에서 시간당 가공비, 원가 가산율, 환봉 지름을 조정합니다. 소재비·셋업비·가공 시간의 수동값이 자동 계산보다 우선합니다. **업체 단가 보정**에서 동일 사양·수량의 업체 공급가액 합계를 넣으면 이 견적에 적용할 임률을 역산합니다. [가격 출처와 계산식](RATES.md)을 확인하세요.
6. 수량 비교표의 행을 선택해 수량을 바꿉니다. VAT는 선택 사항입니다. Ctrl+S로 새 기록을 저장하거나 **견적서 PDF**로 내보냅니다. 종료 전 직접 저장하세요.

보관함은 `%LOCALAPPDATA%\Millnote\quotes`에 평문으로 저장되며 도면 사본을 포함합니다. PDF에는 작업 메모가 표시되고 도면 이미지·OCR 원문은 들어가지 않습니다. 예제는 설명용으로 새로 그린 두 그림과 사전 입력값입니다. 같은 파일은 예제임을 표시하고 입력값을 불러옵니다. 예제 인식과 신규 도면 OCR은 별도 경로입니다.

## OpenRouter 연결

- **설정**에서 발급한 키와 이미지 입력 및 JSON 출력을 지원하는 모델 ID를 등록합니다. 기본 모델은 `google/gemini-3.5-flash`입니다. 키는 실행 중에만 유지하거나 사용자 선택으로 Windows DPAPI에 보관합니다. 앱에서 삭제하면 해당 PC의 키만 지워집니다.
- 저장 후 **설정 → 연결 및 이미지 인식 테스트**를 누르면 자체 생성한 합성 이미지 1장으로 재질과 치수 3개를 점검합니다. 이때 현재 도면은 보내지 않습니다.
- **AI 분석 → 전송하고 분석**을 선택하면 도면 내용을 OpenRouter와 해당 모델 제공사로 전송합니다. 두 기능 모두 과금될 수 있습니다. 외부 반출이 허용된 도면에만 사용하세요. 결과에서 필요한 필드만 선택합니다. 원가 계산은 PC에서 실행합니다.
- 키나 고객 도면을 이슈·PR·로그에 붙여넣지 마세요. 키 관리는 [OpenRouter 설정](https://openrouter.ai/settings/keys)에서 할 수 있습니다.

## 빌드 및 테스트

Windows x64, PowerShell 7, Windows 10/11 SDK의 UnionMetadata, .NET Framework 4.8, WebView2 Runtime을 준비합니다. [Microsoft.Web.WebView2 1.0.2903.40](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.2903.40)을 푼 SDK 루트를 지정합니다. JS 테스트에는 Node.js 20 이상이 필요합니다.

```powershell
$sdk = "C:\SDK\Microsoft.Web.WebView2.1.0.2903.40"
./build.ps1 -Sdk $sdk
node --test extract.test.js pricing.test.js
foreach ($suite in "RouterTests","RouterProbeTests") {
  & "$env:SystemRoot\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /codepage:65001 /out:$suite.exe /r:System.Web.Extensions.dll /r:System.Drawing.dll /r:System.Net.Http.dll Router.cs RouterProbe.cs "$suite.cs"
  if ($LASTEXITCODE) { throw "컴파일 실패" }
  & ".\$suite.exe"
  if ($LASTEXITCODE) { throw "테스트 실패" }
}
./build.ps1 -Test -Sdk $sdk
```

배포할 파일은 `Millnote` 폴더의 실행 파일과 DLL 3개입니다. 테스트 빌드는 `preview` 아래 별도 프로필을 사용합니다. 테스트에서는 모의 응답과 로컬 OCR, 키 보관·삭제, 단가 역산, PDF 출력을 검사합니다. 인증이 필요한 외부 API 호출은 자동화 테스트에 포함하지 않습니다.
