using System;
using System.Web.Script.Serialization;
using D=System.Collections.Generic.Dictionary<string,object>;
class RouterTests{
 static void Assert(bool x,string label){if(!x)throw new Exception(label);Console.WriteLine("PASS "+label);}
 static void Main(){try{Run();}catch(Exception e){while(e!=null){ Console.WriteLine(e.GetType().FullName);try{Console.WriteLine(e.Message);}catch{}e=e.InnerException;} Environment.ExitCode=1;}} static void Run(){
  string image="data:image/png;base64,AA==";
  var s=new JavaScriptSerializer();
  var body=s.Deserialize<D>(Router.Build(Router.Model,image));
  var user=(D)((System.Collections.IList)body["messages"])[1];
  var picture=(D)((System.Collections.IList)user["content"])[1];
  Assert((string)((D)picture["image_url"])["url"]==image && (string)picture["type"]=="image_url","image data");
  Assert(!body.ContainsKey("key") && (string)body["model"]==Router.Model,"no credential in payload");
  Assert((string)body["model"]=="openrouter/free"&&!body.ContainsKey("models"),"default free router without paid fallback");
  Assert((string)((D)body["response_format"])["type"]=="json_object","JSON mode for image understanding");
  var caps=(D)((D)body["provider"])["max_price"];
  foreach(var field in new[]{"prompt","completion","image","request"})
    Assert((int)caps[field]==0,"zero price limit "+field);
  string pinned="vendor/vision-1.0:free";
  Assert((string)s.Deserialize<D>(Router.Build(pinned,image))["model"]==pinned&&Router.SavedModel(pinned)==pinned,"keep explicit free choice");
  foreach(var id in new[]{null,"","google/gemini-4-neon","google/gemini-3.5-flash","openrouter/auto","vendor/model","vendor/model:free:online","vendor/model:free/other","vendor/model:free\n","vendor/model:free ","vendor/model:free:free","vendor/model:FREE","provider/"+new string('a',124)+":free"}){
   bool blocked=false;
   try{Router.Build(id,image);}catch(ApplicationException){blocked=true;}
   Assert(blocked&&Router.SavedModel(id)=="openrouter/free","reject paid or malformed choice before transmission and migrate");
  }
  Assert(Router.ErrorMessage(429).Contains("한도")&&Router.ErrorMessage(404).Contains("무료"),"capacity guidance");
  var spoof=s.Serialize(new {choices=new[]{new{finish_reason="stop",message=new {content=s.Serialize(new {material="SUS304",_usedModel="fake/model"})}}}});
  Assert(!Router.Parse(spoof).ContainsKey("_usedModel"),"ignore untrusted model ID inside generated content");
  bool metaOnly=false;
  try {Router.Parse(s.Serialize(new {choices=new[]{new {finish_reason="stop",message=new {content=s.Serialize(new {_usedModel="fake/model"})}}}}));}
  catch(ApplicationException){metaOnly=true;}
  Assert(metaOnly,"model metadata alone is not a drawing result");
  var envelope=s.Deserialize<D>(spoof);
  envelope["model"]=pinned;
  Assert((string)Router.Parse(s.Serialize(envelope))["_usedModel"]==pinned,"show actual routed model");
  envelope["model"]="<script>";
  Assert(!Router.Parse(s.Serialize(envelope)).ContainsKey("_usedModel"),"unsafe metadata ignored");
  var sample=s.Serialize(new {choices=new[]{new{finish_reason="stop",message=new {content=""+s.Serialize(new{material="SM45C",length=65,taps=3,boss=true,note="안내"})}}}});
  var result=Router.Parse(sample);
  Assert((string)result["material"]=="SM45C"&&(int)result["taps"]==3&&(bool)result["boss"],"parsed response");
  bool invalid=false;
  try{Router.Parse("{\"choices\":[]}");}catch(ApplicationException){invalid=true;}
  Assert(invalid,"empty response");
  invalid=false;
  try{Router.Parse(sample.Replace("stop","length"));}catch(ApplicationException){invalid=true;}
  Assert(invalid,"truncation");
  invalid=false;
  try{Router.CheckModel("unsupported");}catch(ApplicationException){invalid=true;}
  Assert(invalid,"invalid model");
 }
}

