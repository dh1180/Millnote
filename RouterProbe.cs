using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.IO;
using System.Threading.Tasks;

// Only generated pixels are transmitted by this diagnostic.
static class RouterProbe
{
    public static async Task<string> Run(string key, string model)
    {
        var fields = await Router.Analyze(key, model, CreateImage()).ConfigureAwait(false);
        Validate(fields);
        object used;
        return "연결 성공 · SUS304와 120 × 12 × 8 mm 확인 · " +
            (fields.TryGetValue("_usedModel",out used)?(string)used:model);
    }

    internal static string CreateImage()
    {
        using (var image = new Bitmap(960, 380))
        using (var g = Graphics.FromImage(image))
        using (var heading = new Font("Arial", 30, FontStyle.Bold, GraphicsUnit.Pixel))
        using (var label = new Font("Arial", 46, FontStyle.Bold, GraphicsUnit.Pixel))
        using (var pen = new Pen(Color.Black, 3))
        using (var stream = new MemoryStream())
        {
            g.Clear(Color.White);
            g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
            g.DrawString("RECTANGULAR BAR   /   FINISHED PART", heading, Brushes.Black, 48, 24);
            g.DrawRectangle(pen, 55, 90, 850, 85);
            g.DrawString("MATERIAL SUS304", label, Brushes.Black, 48, 198);
            g.DrawString("LENGTH x WIDTH x HEIGHT", heading, Brushes.Black, 48, 263);
            g.DrawString("120 x 12 x 8 mm", label, Brushes.Black, 48, 302);
            image.Save(stream, ImageFormat.Png);
            return "data:image/png;base64," + Convert.ToBase64String(stream.ToArray());
        }
    }

    static bool Dimension(IDictionary<string, object> fields, string name, double expected)
    {
        object value;
        return fields.TryGetValue(name, out value)
            && (value is int || value is long || value is double || value is decimal)
            && Convert.ToDouble(value) == expected;
    }

    internal static void Validate(IDictionary<string, object> fields)
    {
        object material;
        if (fields == null || !fields.TryGetValue("material", out material)
            || !string.Equals(material as string, "SUS304", StringComparison.Ordinal)
            || !Dimension(fields, "length", 120) || !Dimension(fields, "width", 12)
            || !Dimension(fields, "height", 8))
        {
            throw new ApplicationException("연결됐지만 테스트 이미지의 재질이나 치수를 정확히 읽지 못했습니다. 이미지 인식 모델을 확인하세요.");
        }
    }
}
