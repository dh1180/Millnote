using System;
using System.Collections;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Web.Script.Serialization;
using Fields = System.Collections.Generic.Dictionary<string, object>;

// No authorization or live requests are used here.
static class RouterProbeTests
{
    static void Check(bool ok, string name)
    {
        if (!ok) throw new Exception(name);
        Console.WriteLine("PASS " + name);
    }

    static void Reject(Fields data, string name)
    {
        try { RouterProbe.Validate(data); }
        catch (ApplicationException) { Check(true, name); return; }
        throw new Exception(name);
    }

    static void Main()
    {
        var serializer = new JavaScriptSerializer();
        string image = RouterProbe.CreateImage();
        var payload = serializer.Deserialize<Fields>(Router.Build(Router.Model, image));
        var user = (Fields)((IList)payload["messages"])[1];
        var parts = (IList)user["content"];
        var picture = (Fields)parts[1];
        Check(parts.Count == 2 && (string)((Fields)picture["image_url"])["url"] == image,
              "generated image is the only image in the request");
        using (var data = new MemoryStream(Convert.FromBase64String(image.Split(',')[1])))
        using (var bitmap = Image.FromStream(data))
        {
            Check(bitmap.RawFormat.Guid == ImageFormat.Png.Guid && bitmap.Width == 960
                && bitmap.Height == 380, "in-memory PNG is decodable");
        }

        string json = serializer.Serialize(new { material = "SUS304", length = 120, width = 12.0m, height = 8 });
        var valid = Router.Parse(serializer.Serialize(new {
            choices = new[] { new { finish_reason = "stop", message = new { content = json } } }
        }));
        RouterProbe.Validate(valid);
        Check(true, "parsed material and three dimensions");
        foreach (string name in new[] { "material", "length", "width", "height" })
        {
            var missing = new Fields(valid);
            missing.Remove(name);
            Reject(missing, "missing " + name);
        }
        var wrong = new Fields(valid); wrong["material"] = "SM45C"; Reject(wrong, "wrong grade");
        var swapped = new Fields(valid); swapped["width"] = 8; swapped["height"] = 12; Reject(swapped, "swapped dimensions");
        var text = new Fields(valid); text["length"] = "120"; Reject(text, "numeric string");
        Reject(null, "absent response");
    }
}

