using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.WindowsRuntime;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using Windows.Globalization;
using Windows.Graphics.Imaging;
using Windows.Media.Ocr;

// All recognition stays inside Windows. The result is evidence for the user
// and the label parser. No inference from pixel distances is performed.
public static class Ocr
{
    static readonly SemaphoreSlim Gate = new SemaphoreSlim(1, 1);
    public static async Task<string> Read(byte[] bytes)
    {
        if (bytes == null || bytes.Length == 0)
            throw new ApplicationException("도면 이미지를 먼저 선택하세요.");
        await Gate.WaitAsync().ConfigureAwait(false);
        try
        {
            // Decode, rescale and rotate away from the WebView UI thread.
            return await Task.Run(() => ReadCore(bytes)).ConfigureAwait(false);
        }
        catch (ApplicationException) { throw; }
        catch (Exception ex)
        {
            throw new ApplicationException("Windows 문자 인식에 실패했습니다. 이미지 해상도와 Windows 언어 설정의 문자 인식 기능을 확인하세요.", ex);
        }
        finally { Gate.Release(); }
    }

    static OcrEngine ForLanguage(string tag)
    {
        try { return OcrEngine.TryCreateFromLanguage(new Language(tag)); }
        catch (Exception) { return null; }
    }

    static async Task<string> ReadCore(byte[] bytes)
    {
        var en = ForLanguage("en-US");
        var ko = ForLanguage("ko-KR");
        var primary = en ?? ko ?? OcrEngine.TryCreateFromUserProfileLanguages();
        if (primary == null)
            throw new ApplicationException("Windows 설정에서 영어 또는 한국어 문자 인식(OCR) 언어 기능을 설치하세요.");

        var text = new StringBuilder();
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        using (var stream = new MemoryStream(bytes, false))
        using (var source = Image.FromStream(stream))
        {
            if ((long)source.Width * source.Height > 48000000)
                throw new ApplicationException("이미지가 너무 큽니다. 도면 부분을 잘라서 다시 불러오세요.");
            int limit = Math.Min(3600, (int)OcrEngine.MaxImageDimension);
            double factor = Math.Min(4, Math.Min((double)limit / Math.Max(source.Width, source.Height),
                                      Math.Sqrt(7000000.0 / source.Width / source.Height)));
            // Keep large, already legible rasters close to their original size.
            if (factor > 1 && factor < 1.25) factor = 1;
            int w = Math.Max(1, (int)Math.Round(source.Width * factor));
            int h = Math.Max(1, (int)Math.Round(source.Height * factor));
            using (var bmp = new Bitmap(w, h, PixelFormat.Format32bppArgb))
            {
                using (var g = Graphics.FromImage(bmp))
                {
                    g.Clear(Color.White);
                    g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                    g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                    g.DrawImage(source, new Rectangle(0, 0, w, h), 0, 0, source.Width, source.Height, GraphicsUnit.Pixel);
                }
                byte[] gray = Gray(bmp);
                // CAD exports sometimes use white annotations on dark backgrounds.
                long sum = 0;
                for (int i = 0; i < gray.Length; ++i) sum += gray[i];
                if (sum < gray.Length * 105L)
                    for (int i = 0; i < gray.Length; ++i) gray[i] = (byte)(255 - gray[i]);

                using (var page = MakeBitmap(gray, w, h))
                {
                    Add(await primary.RecognizeAsync(page), text, seen, false);
                    if (en != null && ko != null)
                        Add(await ko.RecognizeAsync(page), text, seen, true);
                }
                // Conventional dimensions running bottom-to-top become horizontal.
                byte[] rotated = new byte[w * h];
                for (int y = 0; y < h; ++y)
                    for (int x = 0; x < w; ++x)
                        rotated[x * h + (h - 1 - y)] = gray[y * w + x];
                // For scans turned sideways, prefer the reading direction with
                // more recognizable number strings. Do not combine readings
                // of the same callout at opposing angles.
                OcrResult vertical;
                using (var page = MakeBitmap(rotated, h, w))
                    vertical = await primary.RecognizeAsync(page);
                if (Score(vertical) < 3)
                {
                    Array.Reverse(rotated);
                    using (var page = MakeBitmap(rotated, h, w))
                    {
                        var other = await primary.RecognizeAsync(page);
                        if (Score(other) > Score(vertical)) vertical = other;
                        else Array.Reverse(rotated);
                    }
                }
                if (Score(vertical) > 0)
                {
                    Add(vertical, text, seen, false);
                    if (en != null && ko != null && Score(vertical) >= 3)
                        using (var page = MakeBitmap(rotated, h, w))
                            Add(await ko.RecognizeAsync(page), text, seen, true);
                }
            }
        }
        return text.ToString().Trim();
    }

    static int Score(OcrResult result)
    {
        int score = 0;
        foreach (var line in result.Lines)
            score += Regex.Matches(line.Text, @"[0-9]").Count;
        return score;
    }

    static byte[] Gray(Bitmap bmp)
    {
        var pixels = new byte[bmp.Width * bmp.Height * 4];
        var data = bmp.LockBits(new Rectangle(0, 0, bmp.Width, bmp.Height), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
        try { Marshal.Copy(data.Scan0, pixels, 0, pixels.Length); }
        finally { bmp.UnlockBits(data); }
        var gray = new byte[pixels.Length / 4];
        for (int i = 0, p = 0; i < gray.Length; ++i, p += 4)
            gray[i] = (byte)((pixels[p] * 29 + pixels[p + 1] * 150 + pixels[p + 2] * 77) >> 8);
        return gray;
    }

    static SoftwareBitmap MakeBitmap(byte[] gray, int width, int height)
    {
        return SoftwareBitmap.CreateCopyFromBuffer(gray.AsBuffer(), BitmapPixelFormat.Gray8, width, height, BitmapAlphaMode.Ignore);
    }

    static void Add(OcrResult result, StringBuilder text, HashSet<string> seen, bool koreanOnly)
    {
        foreach (var line in result.Lines)
        {
            if (text.Length >= 48000) break;
            string s = line.Text.Trim();
            if (koreanOnly && !Regex.IsMatch(s, "[가-힣]")) continue;
            if (s.Length == 0 || !seen.Add(s)) continue;
            text.AppendLine(s);
        }
    }
}

