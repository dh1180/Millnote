using System;
using System.Runtime.InteropServices.WindowsRuntime;
using System.Threading.Tasks;
using Windows.Data.Pdf;
using Windows.Graphics.Imaging;
using Windows.Storage.Streams;

// Millnote serializes access to one source document. Only requested pages are
// rasterized, and neither the original file nor a temporary copy is saved.
sealed class PdfImport
{
    const int MaxBytes = 16 * 1024 * 1024;
    const int MaxPageBytes = 10499000; // Keep the data URL below 14 million characters.
    InMemoryRandomAccessStream source;
    PdfDocument document;

    // Windows.Data.Pdf scales its destination dimensions by the WinRT
    // resolution scale. This may differ from the WinForms monitor DPI.
    static double PdfScale()
    {
        try
        {
            // This desktop process has no CoreWindow for GetForCurrentView().
#pragma warning disable 0618
            double ratio = (int)Windows.Graphics.Display.DisplayProperties.ResolutionScale / 100.0;
#pragma warning restore 0618
            if (ratio >= 1 && ratio <= 5) return ratio;
        }
        catch (Exception) { }
        using (var g = System.Drawing.Graphics.FromHwnd(IntPtr.Zero))
            return Math.Max(1, g.DpiX / 96.0);
    }

    public void Close()
    {
        document = null;
        if (source != null) source.Dispose();
        source = null;
    }

    public async Task<int> Open(string data)
    {
        Close();
        const string tooLarge = "PDF는 16 MB까지 열 수 있습니다. 필요한 페이지만 분리해 다시 시도하세요.";
        if (data.Length > ((MaxBytes + 2) / 3) * 4) throw new ApplicationException(tooLarge);
        try
        {
            byte[] bytes = Convert.FromBase64String(data);
            if (bytes.Length > MaxBytes) throw new ApplicationException(tooLarge);
            if (bytes.Length == 0) throw new ApplicationException("빈 PDF 파일입니다.");
            source = new InMemoryRandomAccessStream();
            await source.WriteAsync(bytes.AsBuffer());
            source.Seek(0);
            document = await PdfDocument.LoadFromStreamAsync(source);
            if (document.PageCount == 0) throw new ApplicationException("PDF에 표시할 페이지가 없습니다.");
            return checked((int)document.PageCount);
        }
        catch (ApplicationException) { Close(); throw; }
        catch (Exception ex)
        {
            Close();
            throw new ApplicationException("PDF를 열 수 없습니다. 파일이 손상되었거나 암호가 필요할 수 있습니다. 암호 없이 열리는 PDF로 다시 저장하세요.", ex);
        }
    }

    public async Task<string> Render(int index, bool preview = false)
    {
        if (document == null || index < 0 || index >= document.PageCount)
            throw new ApplicationException("PDF 페이지 번호를 확인하세요.");
        try
        {
            using (var page = document.GetPage((uint)index))
            {
                double w = page.Size.Width, h = page.Size.Height;
                if (!(w > 0 && h > 0) || double.IsInfinity(w) || double.IsInfinity(h))
                    throw new ApplicationException("페이지 크기를 확인할 수 없습니다.");

                // Preserve fine CAD lines in PNG. For dense scans use a smaller
                // JPEG instead of sending a large bitmap through WebView2.
                double dpiScale = PdfScale();
                int[] edges = preview ? new[] { 650 } : new[] { 3200, 2500, 1600 };
                foreach (int edge in edges)
                {
                    bool png = preview || edge == 3200;
                    double scale = edge / dpiScale / Math.Max(w, h);
                    var options = new PdfPageRenderOptions {
                        DestinationWidth = (uint)Math.Max(1, Math.Round(w * scale)),
                        DestinationHeight = (uint)Math.Max(1, Math.Round(h * scale)),
                        BackgroundColor = Windows.UI.Colors.White,
                        BitmapEncoderId = png ? BitmapEncoder.PngEncoderId : BitmapEncoder.JpegEncoderId
                    };
                    using (var output = new InMemoryRandomAccessStream())
                    {
                        await page.RenderToStreamAsync(output, options);
                        if (output.Size == 0 || output.Size > MaxPageBytes) continue;
                        uint size = (uint)output.Size;
                        using (var reader = new DataReader(output.GetInputStreamAt(0)))
                        {
                            if (await reader.LoadAsync(size) != size) continue;
                            byte[] bytes = new byte[size];
                            reader.ReadBytes(bytes);
                            return (png ? "data:image/png;base64," : "data:image/jpeg;base64,")
                                + Convert.ToBase64String(bytes);
                        }
                    }
                }
            }
            throw new ApplicationException("PDF 페이지 용량이 큽니다. 해상도를 낮춰 다시 저장하세요.");
        }
        catch (ApplicationException) { throw; }
        catch (Exception ex)
        {
            throw new ApplicationException("PDF 페이지를 이미지로 변환하지 못했습니다. 해당 페이지를 PNG로 내보낸 뒤 다시 시도하세요.", ex);
        }
    }
}
