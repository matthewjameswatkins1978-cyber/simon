using System;
using System.Linq;
using System.Net.Http;
using System.Net.Http.Json;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;

// Returns data only. Desk authority stays in the local operator runtime.
sealed class Planner : IDisposable {
    readonly HttpClient client = new(new HttpClientHandler{AllowAutoRedirect=false}){
        Timeout=TimeSpan.FromSeconds(40),MaxResponseContentBufferSize=128*1024
    };
    readonly SemaphoreSlim gate=new(1,1);
    const string Model="gpt-6-luna";
    // USD microdollars. Reserve before sending, including on cancellation.
    // At most 49,152 request bytes plus fixed rules/schema and 2,200 output tokens.
    const int Limit=500000, Reserve=10000;
    int spent;
    readonly string key;
    readonly bool fixture,automatic;
    public Planner(bool test,bool simulate){
        fixture=simulate;automatic=!test;
        key=test?null:Environment.GetEnvironmentVariable("OPENAI_API_KEY")??
            Environment.GetEnvironmentVariable("OPENAI_API_KEY",EnvironmentVariableTarget.User);
    }
    static readonly string Rules=ReadGuide();
    static string ReadGuide(){
        using var stream=typeof(Planner).Assembly.GetManifestResourceStream("AGENT.md");
        using var reader=new System.IO.StreamReader(stream);
        return reader.ReadToEnd();
    }
    static readonly object schema=new {
        type="object",additionalProperties=false,required=new[]{"reply","steps"},
        properties=new {
            reply=new {type="string"},
            steps=new {type="array",items=new {
                type="object",additionalProperties=false,required=new[]{"action","valueJson"},
                properties=new {action=new {type="string"},valueJson=new {type="string"}}
            }}
        }
    };
    public object Status()=>new {model=Model,automatic,configured=fixture||!string.IsNullOrWhiteSpace(key),spent,limit=Limit};
    public async Task Handle(HttpContext ctx){
        var req=ctx.Request;var res=ctx.Response;
        res.Headers.CacheControl="no-store";
        var token=ctx.RequestAborted;
        if(req.Method!="POST" || req.Headers.Origin.ToString()!="http://"+req.Host.Value ||
           req.Headers["X-POST-Operator"].ToString()!="1" || !req.HasJsonContentType()){
            res.StatusCode=403;return;
        }
        if(!fixture&&string.IsNullOrWhiteSpace(key)){res.StatusCode=503;return;}
        if(!gate.Wait(0)){res.StatusCode=429;return;}
        try{
            using var data=await JsonDocument.ParseAsync(req.Body,cancellationToken:token);
            var root=data.RootElement;
            if(root.ValueKind!=JsonValueKind.Object||!root.TryGetProperty("instruction",out var instruction)||
                instruction.ValueKind!=JsonValueKind.String||instruction.GetString().Length is 0 or >4096){
                res.StatusCode=400;return;
            }
            var body=new {
                model=Model,reasoning_effort="none",store=false,max_completion_tokens=2200,
                messages=new[]{new {role="developer",content=Rules},new {role="user",content=root.GetRawText()}},
                response_format=new {type="json_schema",json_schema=new {name="post_plan",strict=true,schema}}
            };
            using var message=new HttpRequestMessage(HttpMethod.Post,"https://api.openai.com/v1/chat/completions"){
                Content=JsonContent.Create(body)
            };
            string answer;
            if(spent+Reserve>Limit){res.StatusCode=402;return;}
            if(fixture){
                answer="""{"reply":"Fixture","steps":[{"action":"preview","valueJson":"0.37"},{"action":"cut","valueJson":"null"}]}""";
            }else{
                message.Headers.Authorization=new("Bearer",key);
                spent+=Reserve;
                using var response=await client.SendAsync(message,token);
                if(!response.IsSuccessStatusCode){res.StatusCode=(int)response.StatusCode;return;}
                using var json=JsonDocument.Parse(await response.Content.ReadAsStringAsync(token));
                if(json.RootElement.TryGetProperty("usage",out var usage)&&
                    usage.TryGetProperty("prompt_tokens",out var input)&&usage.TryGetProperty("completion_tokens",out var output)){
                    var cost=(int)Math.Ceiling(input.GetInt32()*0.125+output.GetInt32()*0.50);
                    spent+=Math.Max(0,cost)-Reserve;
                }
                var choice=json.RootElement.GetProperty("choices")[0];
                if(choice.GetProperty("finish_reason").GetString()!="stop"){res.StatusCode=422;return;}
                answer=choice.GetProperty("message").GetProperty("content").GetString();
            }
            using var plan=JsonDocument.Parse(answer);
            res.Headers["X-POST-MicroUSD"]=spent.ToString();
            await res.WriteAsJsonAsync(plan.RootElement,token);
        }catch(OperationCanceledException){if(!res.HasStarted)res.StatusCode=504;}
        catch(BadHttpRequestException e){res.StatusCode=e.StatusCode;}
        catch(Exception){if(!res.HasStarted)res.StatusCode=502;}
        finally{gate.Release();}
    }
    public void Dispose(){client.Dispose();gate.Dispose();}
}
