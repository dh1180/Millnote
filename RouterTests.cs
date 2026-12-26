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

