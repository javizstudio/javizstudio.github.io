// The Python that runs a mission: the player's code, then the mission's hidden check.
// The same text runs in the browser (Pyodide, in a Web Worker) and in the tests (python3).

export const HARNESS = String.raw`
import builtins, contextlib, io, json, traceback

def _where(e):
    mine = [f for f in traceback.extract_tb(e.__traceback__) if f.filename == "<your code>"]
    line = mine[-1].lineno if mine else getattr(e, "lineno", None)
    text = "".join(traceback.format_exception_only(type(e), e)).strip().splitlines()
    text = text[-1] if text and not isinstance(e, SyntaxError) else "SyntaxError: " + (e.msg or "invalid syntax")
    return ("line %d: " % line if line else "") + text

def run_mission_json(req_json):
    req = json.loads(req_json)
    code, check, stdin = req["code"], req.get("check", ""), list(req.get("stdin") or [])
    feed = iter(stdin)
    buf = io.StringIO()

    def fake_input(prompt=""):
        try:
            value = next(feed)
        except StopIteration:
            raise EOFError("input() was called, but this mission only types %d answer(s) for you" % len(stdin))
        buf.write(str(prompt) + value + "\n")
        return value

    ns = {"__name__": "__main__", "__builtins__": dict(vars(builtins), input=fake_input)}
    result = {"output": "", "error": "", "passed": False, "message": ""}
    with contextlib.redirect_stdout(buf):
        try:
            exec(compile(code, "<your code>", "exec"), ns)
        except BaseException as e:
            result["error"] = _where(e)
    result["output"] = buf.getvalue()
    if result["error"]:
        return json.dumps(result)
    try:
        with contextlib.redirect_stdout(io.StringIO()):
            exec(check, {"out": result["output"], "ns": ns, "src": code})
        result["passed"] = True
    except AssertionError as e:
        result["message"] = str(e) or "Not quite yet."
    except BaseException as e:
        if any(f.filename == "<your code>" for f in traceback.extract_tb(e.__traceback__)):
            result["message"] = "Your code crashed when I tested it. " + _where(e)
        elif isinstance(e, KeyError):
            result["message"] = "I could not find %s in your code. Did you keep the name from the starter code?" % e
        else:
            result["message"] = "My test crashed on your code: %s: %s" % (type(e).__name__, e)
    return json.dumps(result)
`;

export type RunResult = { output: string; error: string; passed: boolean; message: string };
export type RunRequest = { code: string; check: string; stdin?: string[] };
