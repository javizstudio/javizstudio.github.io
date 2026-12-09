// Plays every OpenCV Lab mission with real OpenCV (cv2 4.9 in Pyodide, the same build the browser uses) and the SAME harness text:
// the starter must fail without an error, the solution must pass on the visible and the hidden picture, an answer copied from the visible
// picture must fail on the hidden one, and plausible wrong answers must be turned away. Alternative correct answers must pass.
// The first run downloads numpy and opencv-python from the Pyodide CDN (about 61 MB) and caches them in node_modules/pyodide.
// Run with: npm run test:opencv
import { loadPyodide, type PyodideInterface } from "pyodide";
import { HARNESS, type RunResult } from "./harness";
import { RANKS, WORLDS, missions, rankFor, worldStart } from "./missions";
import { CHEATSHEET } from "./cheatsheet";
import { describeFatal } from "./fatal";

let failed = 0;
const fail = (msg: string) => {
    failed++;
    console.log(`✗ ${msg}`);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(`${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

// ---------- wrong answers: [mission id, why it is wrong, code] ----------
const WRONG: [string, string, string][] = [
    ["shape", "three numbers", "result = img.shape"],
    ["shape", "typed in from the visible picture", "result = (120, 160)"],
    ["shape", "width first", "result = (img.shape[1], img.shape[0])"],
    ["pixel", "x and y swapped", "result = img[60, 40]"],
    ["pixel", "RGB order", "result = img[40, 60][::-1]"],
    ["pixel", "only one channel", "result = img[40, 60, 0]"],
    ["pixel", "typed in", "result = (40, 40, 220)"],
    ["crop", "rows and columns swapped", "result = img[40:100, 20:80]"],
    ["crop", "too few columns", "result = img[20:80, 40:80]"],
    ["crop", "off by one", "result = img[20:79, 40:99]"],
    ["copy", "paints the original", "out = img\nout[0:30, 0:30] = 255\nresult = out"],
    ["copy", "black instead of white", "out = img.copy()\nout[0:30, 0:30] = 0\nresult = out"],
    ["copy", "only the patch", "out = img.copy()\nout[0:30, 0:30] = 255\nresult = out[0:30, 0:30]"],
    ["gray", "RGB code", "result = cv2.cvtColor(img, cv2.COLOR_RGB2GRAY)"],
    ["gray", "the blue channel", "result = img[:, :, 0]"],
    ["gray", "a third axis", "result = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)[..., None]"],
    ["gray", "float picture", "result = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(float)"],
    ["hsv-mask", "inRange on the BGR picture", "result = cv2.inRange(img, np.array([40, 80, 80]), np.array([80, 255, 255]))"],
    ["hsv-mask", "RGB2HSV", "hsv = cv2.cvtColor(img, cv2.COLOR_RGB2HSV)\nresult = cv2.inRange(hsv, np.array([40, 80, 80]), np.array([80, 255, 255]))"],
    ["hsv-mask", "the blue balls", "hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)\nresult = cv2.inRange(hsv, np.array([100, 80, 80]), np.array([130, 255, 255]))"],
    ["hsv-mask", "upside down", "hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)\nresult = 255 - cv2.inRange(hsv, np.array([40, 80, 80]), np.array([80, 255, 255]))"],
    ["hsv-mask", "0 and 1", "hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)\nresult = (cv2.inRange(hsv, np.array([40, 80, 80]), np.array([80, 255, 255])) // 255).astype(np.uint8)"],
    ["keep-colour", "the wrong mask", "hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)\nmask = cv2.inRange(hsv, np.array([40, 80, 80]), np.array([80, 255, 255]))\nresult = cv2.bitwise_and(img, img, mask=255 - mask)"],
    ["keep-colour", "the mask itself", "hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)\nresult = cv2.inRange(hsv, np.array([40, 80, 80]), np.array([80, 255, 255]))"],
    ["keep-colour", "the HSV picture", "result = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)"],
    ["split-merge", "nothing changes", "result = cv2.merge(cv2.split(img))"],
    ["split-merge", "green and blue swapped", "b, g, r = cv2.split(img)\nresult = cv2.merge([g, b, r])"],
    ["rectangle", "blue rectangle", "out = img.copy()\ncv2.rectangle(out, (20, 20), (90, 60), (255, 0, 0), 2)\nresult = out"],
    ["rectangle", "draws on the original", "cv2.rectangle(img, (20, 20), (90, 60), (0, 0, 255), 2)\nresult = img"],
    ["rectangle", "filled", "out = img.copy()\ncv2.rectangle(out, (20, 20), (90, 60), (0, 0, 255), -1)\nresult = out"],
    ["rectangle", "corners as (row, col)", "out = img.copy()\ncv2.rectangle(out, (20, 20), (60, 90), (0, 0, 255), 2)\nresult = out"],
    ["circle-line", "centre as (row, col)", "out = img.copy()\ncv2.circle(out, (60, 80), 15, (0, 255, 0), -1)\ncv2.line(out, (0, 0), (140, 100), (255, 255, 255), 3)\nresult = out"],
    ["circle-line", "thin line", "out = img.copy()\ncv2.circle(out, (80, 60), 15, (0, 255, 0), -1)\ncv2.line(out, (0, 0), (140, 100), (255, 255, 255), 1)\nresult = out"],
    ["circle-line", "no line", "out = img.copy()\ncv2.circle(out, (80, 60), 15, (0, 255, 0), -1)\nresult = out"],
    ["put-text", "black text", 'out = img.copy()\ncv2.putText(out, "OK", (20, 100), cv2.FONT_HERSHEY_SIMPLEX, 1, (0, 0, 0), 2)\nresult = out'],
    ["put-text", "position swapped", 'out = img.copy()\ncv2.putText(out, "OK", (100, 20), cv2.FONT_HERSHEY_SIMPLEX, 1, (255, 255, 255), 2)\nresult = out'],
    ["resize", "height and width swapped", "h, w = img.shape[:2]\nresult = cv2.resize(img, (h // 2, w // 2), interpolation=cv2.INTER_AREA)"],
    ["resize", "typed in size", "result = cv2.resize(img, (80, 60), interpolation=cv2.INTER_AREA)"],
    ["resize", "a third of the size", "h, w = img.shape[:2]\nresult = cv2.resize(img, (w // 3, h // 3), interpolation=cv2.INTER_AREA)"],
    ["enlarge", "default interpolation", "result = cv2.resize(small, None, fx=3, fy=3)"],
    ["enlarge", "cubic", "result = cv2.resize(small, None, fx=3, fy=3, interpolation=cv2.INTER_CUBIC)"],
    ["enlarge", "twice", "result = cv2.resize(small, None, fx=2, fy=2, interpolation=cv2.INTER_NEAREST)"],
    ["rotate", "the other way", "h, w = img.shape[:2]\nM = cv2.getRotationMatrix2D((w / 2, h / 2), -30, 1.0)\nresult = cv2.warpAffine(img, M, (w, h))"],
    ["rotate", "height and width swapped", "h, w = img.shape[:2]\nM = cv2.getRotationMatrix2D((w / 2, h / 2), 30, 1.0)\nresult = cv2.warpAffine(img, M, (h, w))"],
    ["rotate", "half the scale", "h, w = img.shape[:2]\nM = cv2.getRotationMatrix2D((w / 2, h / 2), 30, 0.5)\nresult = cv2.warpAffine(img, M, (w, h))"],
    ["flip", "upside down", "result = cv2.flip(img, 0)"],
    ["flip", "both ways", "result = cv2.flip(img, -1)"],
    ["perspective", "corners in the wrong order", "dst = np.float32([[0, 0], [199, 0], [0, 279], [199, 279]])\nM = cv2.getPerspectiveTransform(pts, dst)\nresult = cv2.warpPerspective(img, M, (200, 280))"],
    ["perspective", "just a resize", "result = cv2.resize(img, (200, 280))"],
    ["perspective", "size swapped", "dst = np.float32([[0, 0], [199, 0], [199, 279], [0, 279]])\nM = cv2.getPerspectiveTransform(pts, dst)\nresult = cv2.warpPerspective(img, M, (280, 200))"],
    ["perspective", "typed-in corners", "src = np.float32([[40, 22], [178, 40], [196, 236], [22, 206]])\ndst = np.float32([[0, 0], [199, 0], [199, 279], [0, 279]])\nresult = cv2.warpPerspective(img, cv2.getPerspectiveTransform(src, dst), (200, 280))"],
    ["gaussian", "a small kernel", "result = cv2.GaussianBlur(img, (3, 3), 0)"],
    ["gaussian", "a huge kernel", "result = cv2.GaussianBlur(img, (21, 21), 0)"],
    ["median", "a Gaussian blur", "result = cv2.GaussianBlur(img, (5, 5), 0)"],
    ["median", "a box blur", "result = cv2.blur(img, (3, 3))"],
    ["median", "no filter", "result = img.copy()"],
    ["bilateral", "a Gaussian blur", "result = cv2.GaussianBlur(img, (9, 9), 0)"],
    ["bilateral", "almost no smoothing", "result = cv2.bilateralFilter(img, 9, 5, 5)"],
    ["sharpen", "a blur kernel", "kernel = np.ones((3, 3), np.float32) / 9\nresult = cv2.filter2D(img, -1, kernel)"],
    ["sharpen", "a stronger kernel", "kernel = np.array([[-1, -1, -1], [-1, 9, -1], [-1, -1, -1]], dtype=np.float32)\nresult = cv2.filter2D(img, -1, kernel)"],
    ["threshold", "inverted", "ret, result = cv2.threshold(gray, 127, 255, cv2.THRESH_BINARY_INV)"],
    ["threshold", "truncated", "ret, result = cv2.threshold(gray, 127, 255, cv2.THRESH_TRUNC)"],
    ["threshold", "the pair, not the picture", "result = cv2.threshold(gray, 127, 255, cv2.THRESH_BINARY)"],
    ["threshold", "0 and 1", "ret, result = cv2.threshold(gray, 127, 1, cv2.THRESH_BINARY)"],
    ["otsu", "a fixed 127", "ret, result = cv2.threshold(gray, 127, 255, cv2.THRESH_BINARY)"],
    ["otsu", "inverted", "ret, result = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)"],
    ["adaptive", "a global threshold", "ret, result = cv2.threshold(gray, 127, 255, cv2.THRESH_BINARY)"],
    ["adaptive", "a small block", "result = cv2.adaptiveThreshold(gray, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 11, 10)"],
    ["adaptive", "C of 2", "result = cv2.adaptiveThreshold(gray, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 31, 2)"],
    ["adaptive", "inverted", "result = cv2.adaptiveThreshold(gray, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY_INV, 31, 10)"],
    ["sobel", "unsigned output", "result = cv2.Sobel(gray, cv2.CV_8U, 1, 0, ksize=3)"],
    ["sobel", "the y direction", "result = cv2.convertScaleAbs(cv2.Sobel(gray, cv2.CV_64F, 0, 1, ksize=3))"],
    ["sobel", "float output", "result = np.abs(cv2.Sobel(gray, cv2.CV_64F, 1, 0, ksize=3))"],
    ["canny", "no blur", "result = cv2.Canny(gray, 50, 150)"],
    ["canny", "very high thresholds", "blur = cv2.GaussianBlur(gray, (5, 5), 0)\nresult = cv2.Canny(blur, 250, 255)"],
    ["canny", "very low thresholds", "blur = cv2.GaussianBlur(gray, (5, 5), 0)\nresult = cv2.Canny(blur, 1, 5)"],
    ["opening", "only an erosion", "result = cv2.erode(bw, np.ones((3, 3), np.uint8))"],
    ["opening", "a closing", "result = cv2.morphologyEx(bw, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))"],
    ["opening", "a huge kernel", "result = cv2.morphologyEx(bw, cv2.MORPH_OPEN, np.ones((15, 15), np.uint8))"],
    ["closing", "only a dilation", "result = cv2.dilate(bw, np.ones((3, 3), np.uint8))"],
    ["closing", "an opening", "result = cv2.morphologyEx(bw, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))"],
    ["count", "RETR_LIST counts the hole", "contours, hierarchy = cv2.findContours(bw, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)\nresult = len(contours)"],
    ["count", "OpenCV 3 style", "_, contours, _ = cv2.findContours(bw, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)\nresult = len(contours)"],
    ["count", "typed in", "result = 6"],
    ["count", "the hierarchy", "contours, hierarchy = cv2.findContours(bw, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)\nresult = len(hierarchy)"],
    ["bbox", "the first contour", "contours, _ = cv2.findContours(bw, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)\nresult = cv2.boundingRect(contours[0])"],
    ["bbox", "the smallest contour", "contours, _ = cv2.findContours(bw, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)\nresult = cv2.boundingRect(min(contours, key=cv2.contourArea))"],
    ["bbox", "only the size", "contours, _ = cv2.findContours(bw, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)\nresult = cv2.boundingRect(max(contours, key=cv2.contourArea))[2:]"],
    ["bbox", "the area", "contours, _ = cv2.findContours(bw, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)\nresult = cv2.contourArea(max(contours, key=cv2.contourArea))"],
    ["approx", "triangles", "contours, _ = cv2.findContours(bw, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)\nresult = sum(1 for c in contours if len(cv2.approxPolyDP(c, 0.04 * cv2.arcLength(c, True), True)) == 3)"],
    ["approx", "four or more corners", "contours, _ = cv2.findContours(bw, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)\nresult = sum(1 for c in contours if len(cv2.approxPolyDP(c, 0.04 * cv2.arcLength(c, True), True)) >= 4)"],
    ["approx", "typed in", "result = 3"],
    ["approx", "five or more corners", "contours, _ = cv2.findContours(bw, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)\nresult = sum(1 for c in contours if len(cv2.approxPolyDP(c, 0.04 * cv2.arcLength(c, True), True)) >= 5)"],
    ["coins", "specks counted", "gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)\nret, bw = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)\ncontours, _ = cv2.findContours(bw, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)\nresult = len(contours)"],
    ["coins", "an area limit that is too big", "gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)\nret, bw = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)\ncontours, _ = cv2.findContours(bw, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)\nresult = len([c for c in contours if cv2.contourArea(c) > 5000])"],
    ["coins", "RGB code", "gray = cv2.cvtColor(img, cv2.COLOR_RGB2GRAY)\nret, bw = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)\ncontours, _ = cv2.findContours(bw, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)\nresult = len([c for c in contours if cv2.contourArea(c) > 100])"],
    ["coins", "typed in", "result = 6"],
    ["lines", "typed-in lines", "result = np.array([[[30, 149, 85, 70]], [[170, 149, 115, 70]]])"],
    ["lines", "lines of the left lane only", "gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)\nedges = cv2.Canny(gray, 50, 150)\nlines = cv2.HoughLinesP(edges, 1, np.pi / 180, 30, minLineLength=30, maxLineGap=10)\nresult = lines[lines[:, 0, 0] < 100]"],
    ["lines", "nothing found", "result = None"],
    ["lines", "a made-up segment", "result = [(0, 0, 199, 0), (0, 10, 199, 10)]"],
    ["lines", "the edge picture", "gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)\nresult = cv2.Canny(gray, 50, 150)"],
    ["circles", "len() of the array", "blur = cv2.medianBlur(gray, 5)\ncircles = cv2.HoughCircles(blur, cv2.HOUGH_GRADIENT, 1, 25, param1=100, param2=20, minRadius=8, maxRadius=30)\nresult = len(circles)"],
    ["circles", "too many false circles", "blur = cv2.medianBlur(gray, 5)\ncircles = cv2.HoughCircles(blur, cv2.HOUGH_GRADIENT, 1, 5, param1=100, param2=8, minRadius=3, maxRadius=40)\nresult = circles.shape[1]"],
    ["circles", "typed in", "result = 5"],
    ["template", "min_loc", "res = cv2.matchTemplate(gray, tpl, cv2.TM_CCOEFF_NORMED)\nresult = cv2.minMaxLoc(res)[2]"],
    ["template", "the centre of the match", "res = cv2.matchTemplate(gray, tpl, cv2.TM_CCOEFF_NORMED)\nx, y = cv2.minMaxLoc(res)[3]\nresult = (x + 12, y + 12)"],
    ["template", "row and column swapped", "res = cv2.matchTemplate(gray, tpl, cv2.TM_CCOEFF_NORMED)\nx, y = cv2.minMaxLoc(res)[3]\nresult = (y, x)"],
    ["template", "SQDIFF with max_loc", "res = cv2.matchTemplate(gray, tpl, cv2.TM_SQDIFF)\nresult = cv2.minMaxLoc(res)[3]"],
    ["template", "typed in", "result = (96, 40)"],
    ["hist", "128 bins", "result = cv2.calcHist([gray], [0], None, [128], [0, 256])"],
    ["hist", "255 bins", "result = cv2.calcHist([gray], [0], None, [255], [0, 256])"],
    ["hist", "the plain bincount, which is shorter", "result = np.bincount(gray.ravel())"],
    ["hist", "the blue channel of a colour copy", "result = cv2.calcHist([cv2.cvtColor(gray, cv2.COLOR_GRAY2BGR)], [0], None, [256], [0, 256]) * 2"],
    ["equalize", "stretch with normalize", "result = cv2.normalize(gray, None, 0, 255, cv2.NORM_MINMAX)"],
    ["equalize", "CLAHE instead", "result = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8)).apply(gray)"],
    ["equalize", "nothing", "result = gray.copy()"],
    ["clahe", "plain equalization", "result = cv2.equalizeHist(gray)"],
    ["clahe", "a huge clip limit", "result = cv2.createCLAHE(clipLimit=40.0, tileGridSize=(8, 8)).apply(gray)"],
    ["clahe", "1x1 tiles", "result = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(1, 1)).apply(gray)"],
];

// ---------- alternative correct answers: [mission id, what is different, code] ----------
const ALSO_RIGHT: [string, string, string][] = [
    ["shape", "two indexes", "result = (img.shape[0], img.shape[1])"],
    ["shape", "a list", "result = [img.shape[0], img.shape[1]]"],
    ["shape", "unpacking", "h, w, _ = img.shape\nresult = np.array([h, w])"],
    ["pixel", "a list", "result = list(img[40, 60])"],
    ["pixel", "chained indexes", "result = [int(v) for v in img[40][60]]"],
    ["crop", "a copy of the slice", "result = img[20:80, 40:100].copy()"],
    ["crop", "two steps", "rows = img[20:80]\nresult = rows[:, 40:100]"],
    ["copy", "np.copy", "out = np.copy(img)\nout[0:30, 0:30] = 255\nresult = out"],
    ["copy", "a colour list", "out = img.copy()\nout[:30, :30] = [255, 255, 255]\nresult = out"],
    ["gray", "the constant as a number", "result = cv2.cvtColor(img, 6)"],
    ["gray", "keywords", "result = cv2.cvtColor(src=img, code=cv2.COLOR_BGR2GRAY)"],
    ["hsv-mask", "a boolean mask", "hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)\nresult = cv2.inRange(hsv, np.array([40, 80, 80]), np.array([80, 255, 255])) > 0"],
    ["hsv-mask", "tuples", "hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)\nresult = cv2.inRange(hsv, (40, 80, 80), (80, 255, 255))"],
    ["hsv-mask", "a narrower hue range", "hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)\nresult = cv2.inRange(hsv, np.array([50, 100, 100]), np.array([70, 255, 255]))"],
    ["keep-colour", "paint the rest black", "hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)\nmask = cv2.inRange(hsv, np.array([40, 80, 80]), np.array([80, 255, 255]))\nout = img.copy()\nout[mask == 0] = 0\nresult = out"],
    ["split-merge", "cvtColor to RGB", "result = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)"],
    ["split-merge", "a reversed slice", "result = img[:, :, ::-1]"],
    ["split-merge", "a reversed slice, made contiguous", "result = np.ascontiguousarray(img[..., ::-1])"],
    ["rectangle", "keywords", "out = img.copy()\ncv2.rectangle(out, pt1=(20, 20), pt2=(90, 60), color=(0, 0, 255), thickness=2)\nresult = out"],
    ["rectangle", "np.copy", "out = np.copy(img)\ncv2.rectangle(out, (20, 20), (90, 60), (0, 0, 255), 2, cv2.LINE_8)\nresult = out"],
    ["circle-line", "keywords", "out = img.copy()\ncv2.circle(out, center=(80, 60), radius=15, color=(0, 255, 0), thickness=-1)\ncv2.line(out, (0, 0), (140, 100), (255, 255, 255), thickness=3)\nresult = out"],
    ["put-text", "keywords", 'out = img.copy()\ncv2.putText(out, "OK", org=(20, 100), fontFace=cv2.FONT_HERSHEY_SIMPLEX, fontScale=1, color=(255, 255, 255), thickness=2)\nresult = out'],
    ["resize", "scale factors", "result = cv2.resize(img, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA)"],
    ["resize", "the default interpolation", "h, w = img.shape[:2]\nresult = cv2.resize(img, (w // 2, h // 2))"],
    ["enlarge", "np.kron", "result = np.kron(small, np.ones((3, 3), np.uint8))"],
    ["enlarge", "np.repeat", "result = np.repeat(np.repeat(small, 3, axis=0), 3, axis=1)"],
    ["rotate", "the centre of pixels", "h, w = img.shape[:2]\nM = cv2.getRotationMatrix2D(((w - 1) / 2, (h - 1) / 2), 30, 1.0)\nresult = cv2.warpAffine(img, M, (w, h))"],
    ["rotate", "keywords", "h, w = img.shape[:2]\nM = cv2.getRotationMatrix2D(center=(w / 2, h / 2), angle=30, scale=1)\nresult = cv2.warpAffine(img, M, dsize=(w, h))"],
    ["flip", "a slice", "result = img[:, ::-1]"],
    ["flip", "np.fliplr", "result = np.fliplr(img)"],
    ["perspective", "targets at 200 and 280", "dst = np.float32([[0, 0], [200, 0], [200, 280], [0, 280]])\nM = cv2.getPerspectiveTransform(pts, dst)\nresult = cv2.warpPerspective(img, M, (200, 280))"],
    ["gaussian", "keywords", "result = cv2.GaussianBlur(img, ksize=(7, 7), sigmaX=0)"],
    ["gaussian", "the sigma OpenCV would pick", "result = cv2.GaussianBlur(img, (7, 7), 1.4)"],
    ["median", "a kernel of 5", "result = cv2.medianBlur(img, 5)"],
    ["median", "keywords", "result = cv2.medianBlur(src=img, ksize=3)"],
    ["bilateral", "keywords", "result = cv2.bilateralFilter(img, d=9, sigmaColor=75, sigmaSpace=75)"],
    ["sharpen", "an integer kernel", "kernel = np.array([[0, -1, 0], [-1, 5, -1], [0, -1, 0]])\nresult = cv2.filter2D(img, -1, kernel)"],
    ["sharpen", "a float64 kernel", "kernel = np.array([[0, -1, 0], [-1, 5, -1], [0, -1, 0]], dtype=np.float64)\nresult = cv2.filter2D(img, -1, kernel)"],
    ["sharpen", "the depth written out", "kernel = np.array([[0, -1, 0], [-1, 5, -1], [0, -1, 0]], np.float32)\nresult = cv2.filter2D(img, cv2.CV_8U, kernel)"],
    ["threshold", "with NumPy", "result = np.where(gray > 127, 255, 0).astype(np.uint8)"],
    ["threshold", "a boolean picture", "result = gray > 127"],
    ["threshold", "type 0", "ret, result = cv2.threshold(gray, 127, 255, 0)"],
    ["otsu", "THRESH_OTSU alone", "ret, result = cv2.threshold(gray, 0, 255, cv2.THRESH_OTSU)"],
    ["otsu", "with a bitwise or", "ret, result = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY | cv2.THRESH_OTSU)"],
    ["otsu", "after a blur", "blur = cv2.GaussianBlur(gray, (5, 5), 0)\nret, result = cv2.threshold(blur, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)"],
    ["adaptive", "keywords", "result = cv2.adaptiveThreshold(gray, 255, adaptiveMethod=cv2.ADAPTIVE_THRESH_GAUSSIAN_C, thresholdType=cv2.THRESH_BINARY, blockSize=31, C=10)"],
    ["sobel", "a 16-bit output", "result = cv2.convertScaleAbs(cv2.Sobel(gray, cv2.CV_16S, 1, 0, ksize=3))"],
    ["canny", "keywords", "blur = cv2.GaussianBlur(gray, (5, 5), 0)\nresult = cv2.Canny(blur, threshold1=50, threshold2=150)"],
    ["opening", "erode then dilate", "k = np.ones((3, 3), np.uint8)\nresult = cv2.dilate(cv2.erode(bw, k), k)"],
    ["opening", "a rectangle element", "k = cv2.getStructuringElement(cv2.MORPH_RECT, (3, 3))\nresult = cv2.morphologyEx(bw, cv2.MORPH_OPEN, k)"],
    ["closing", "dilate then erode", "k = np.ones((3, 3), np.uint8)\nresult = cv2.erode(cv2.dilate(bw, k), k)"],
    ["count", "all the points", "contours, hierarchy = cv2.findContours(bw, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)\nresult = len(contours)"],
    ["count", "index zero", "result = len(cv2.findContours(bw, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)[0])"],
    ["bbox", "a list", "contours, _ = cv2.findContours(bw, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)\nx, y, w, h = cv2.boundingRect(sorted(contours, key=cv2.contourArea)[-1])\nresult = [x, y, w, h]"],
    ["approx", "another epsilon", "contours, _ = cv2.findContours(bw, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)\nresult = sum(1 for c in contours if len(cv2.approxPolyDP(c, 0.03 * cv2.arcLength(c, True), True)) == 4)"],
    ["coins", "a fixed threshold and a lower limit", "gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)\nret, bw = cv2.threshold(gray, 100, 255, cv2.THRESH_BINARY)\ncontours, _ = cv2.findContours(bw, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)\nresult = sum(1 for c in contours if cv2.contourArea(c) > 50)"],
    ["coins", "a blur removes the specks", "gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)\nblur = cv2.medianBlur(gray, 5)\nret, bw = cv2.threshold(blur, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)\ncontours, _ = cv2.findContours(bw, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)\nresult = len(contours)"],
    ["lines", "other parameters, lines as a list", "gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)\nedges = cv2.Canny(gray, 80, 200)\nlines = cv2.HoughLinesP(edges, 1, np.pi / 180, 40, minLineLength=25, maxLineGap=8)\nresult = [tuple(l[0]) for l in lines]"],
    ["circles", "the other way to count", "blur = cv2.medianBlur(gray, 5)\ncircles = cv2.HoughCircles(blur, cv2.HOUGH_GRADIENT, 1, 25, param1=100, param2=20, minRadius=8, maxRadius=30)\nresult = len(circles[0])"],
    ["circles", "another vote threshold", "blur = cv2.medianBlur(gray, 5)\ncircles = cv2.HoughCircles(blur, cv2.HOUGH_GRADIENT, dp=1, minDist=25, param1=100, param2=25, minRadius=8, maxRadius=30)\nresult = int(circles.shape[1])"],
    ["template", "TM_SQDIFF with min_loc", "res = cv2.matchTemplate(gray, tpl, cv2.TM_SQDIFF)\nresult = cv2.minMaxLoc(res)[2]"],
    ["template", "TM_CCOEFF", "res = cv2.matchTemplate(gray, tpl, cv2.TM_CCOEFF)\nresult = cv2.minMaxLoc(res)[3]"],
    ["hist", "a flat array", "result = cv2.calcHist([gray], [0], None, [256], [0, 256]).flatten()"],
    ["hist", "np.bincount", "result = np.bincount(gray.ravel(), minlength=256)"],
    ["clahe", "positional arguments", "result = cv2.createCLAHE(2.0, (8, 8)).apply(gray)"],
];

// In this Pyodide build a failed OpenCV check is a fatal error that kills the interpreter (see fatal.ts), so a test that provokes one must start a new Pyodide.
const CRASHES: [string, string, string, number, RegExp][] = [
    ["gaussian", "an even kernel", "result = cv2.GaussianBlur(img, (6, 6), 0)", 1, /odd number/],
    ["median", "an even kernel", "x = 1\nresult = cv2.medianBlur(img, 4)", 2, /odd number/],
    ["gray", "converting a gray picture again", "gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)\nresult = cv2.cvtColor(gray, cv2.COLOR_BGR2GRAY)", 2, /wrong number of channels/],
    ["coins", "findContours on a colour picture", "result = len(cv2.findContours(img, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)[0])", 1, /black and white picture/],
    ["hsv-mask", "bounds with too few numbers", "result = cv2.inRange(img, np.array([40, 80]), np.array([80, 255]))", 1, /one number for every channel/],
    ["rotate", "a 3 by 3 matrix for warpAffine", "M = np.eye(3)\nh, w = img.shape[:2]\nresult = cv2.warpAffine(img, M, (w, h))", 3, /2 by 3/],
];

class FatalError extends Error {}
let py: PyodideInterface;
async function boot() {
    py = await loadPyodide({ stdout: () => {}, stderr: () => {} });
    await py.loadPackage(["numpy", "opencv-python"], { messageCallback: () => {}, errorCallback: () => {} });
    py.runPython(HARNESS);
}
const call = (req: object): RunResult => {
    py.globals.set("_req", JSON.stringify(req));
    try {
        return JSON.parse(py.runPython("handle_json(_req)")) as RunResult;
    } catch (e) {
        const text = e instanceof Error ? e.message : String(e);
        if ((e as { pyodide_fatal_error?: boolean }).pyodide_fatal_error || /fatal error/.test(text)) throw new FatalError(text);
        throw e;
    }
};
const byId = (id: string) => {
    const m = missions.find((x) => x.id === id);
    if (!m) throw new Error("no mission " + id);
    return m;
};
const play = (id: string, code: string) => call({ code, solution: byId(id).solution, scene: byId(id).scene, check: byId(id).check });
/** Code that returns the answer as it is on the visible picture (a snapshot), like a player who types in what they read */
const snapshotRun = (id: string) => {
    py.globals.set("_sol", byId(id).solution);
    py.globals.set("_scene", byId(id).scene);
    py.runPython("import builtins\nbuiltins._snap = _run_code(_sol, _scene, 0)[0]['result']");
    return play(id, "result = _snap.copy() if hasattr(_snap, 'copy') else _snap");
};

/** The comparison function on its own, with small made-up pictures. Returns [names of failed checks, number of checks]. */
const CMP_PY = `
bad = []
count = [0]
def ck(name, cond):
    count[0] += 1
    if not cond:
        bad.append(name)
rs = np.random.RandomState(1)
A = rs.randint(0, 256, (20, 30, 3)).astype(np.uint8)
G = rs.randint(0, 256, (20, 30)).astype(np.uint8)
M = np.zeros((20, 30), np.uint8); M[5:15, 5:20] = 255
E = {}
ck("same picture", compare(A.copy(), A, {}, E) is None)
ck("one pixel different, exact", compare(A + np.uint8(1) * (np.arange(A.size).reshape(A.shape) == 0), A, {}, E) is not None)
B = A.copy(); B[0, 0, 0] ^= 1
ck("one pixel different, tolerance", compare(B, A, {"tol": 1}, E) is None)
ck("a lot different, tolerance", compare(255 - A, A, {"tol": 5}, E) is not None)
ck("float picture", "uint8" in (compare(A.astype(float), A, {}, E) or ""))
ck("not an array", "NumPy array" in (compare([1, 2], A, {}, E) or ""))
ck("gray for colour", "grayscale" in (compare(G, A, {}, E) or ""))
ck("colour for gray", "colour" in (compare(A, G, {}, E) or ""))
ck("size", "wide" in (compare(A[:10], A, {}, E) or ""))
ck("swapped size is explained", "swapped" in (compare(np.zeros((30, 20, 3), np.uint8), A, {}, E) or ""))
ck("BGR vs RGB", "BGR" in (compare(A[:, :, ::-1].copy(), A, {}, E) or ""))
ck("BGR vs RGB can be off", "BGR" not in (compare(A[:, :, ::-1].copy(), A, {"bgr": False}, E) or ""))
ck("mask: same", compare(M.copy(), M, {"kind": "mask", "tol": 0.9}, E) is None)
ck("mask: bool is accepted", compare(M > 0, M, {"kind": "mask", "tol": 0.9}, E) is None)
ck("mask: a little off", compare(np.roll(M, 1, axis=1), M, {"kind": "mask", "tol": 0.8}, E) is None)
ck("mask: too far off", compare(np.roll(M, 6, axis=1), M, {"kind": "mask", "tol": 0.8}, E) is not None)
ck("mask: inverted", "upside down" in (compare(255 - M, M, {"kind": "mask", "tol": 0.9}, E) or ""))
ck("mask: empty", "black" in (compare(np.zeros_like(M), M, {"kind": "mask", "tol": 0.9}, E) or ""))
ck("mask: 0 and 1", "255" in (compare((M // 255), M, {"kind": "mask", "tol": 0.9}, E) or ""))
ck("a trap fires", "TRAP" == compare(A[:, ::-1].copy(), A, {"traps": [["A[:, ::-1]", "TRAP"]]}, {"A": A, "np": np}))
ck("int: same", compare(np.int64(6), 6, {"kind": "int"}, E) is None)
ck("int: different", compare(5, 6, {"kind": "int"}, E) is not None)
ck("int: a float with a fraction", compare(5.5, 6, {"kind": "int"}, E) is not None)
ck("int: a bool is not a number", compare(True, 1, {"kind": "int"}, E) is not None)
ck("int: a trap fires", compare(7, 6, {"kind": "int", "traps": [["7", "SEVEN"]]}, E) == "SEVEN")
ck("number: within tolerance", compare(1.004, 1.0, {"kind": "number", "tol": 0.01}, E) is None)
ck("number: outside", compare(1.1, 1.0, {"kind": "number", "tol": 0.01}, E) is not None)
ck("values: same tuple", compare((1, 2, 3, 4), np.array([1, 2, 3, 4]), {"kind": "values"}, E) is None)
ck("values: a list and an array", compare([1.0, 2.0], np.array([1, 2], np.uint8), {"kind": "values"}, E) is None)
ck("values: a column array", compare(np.ones((256, 1)), np.ones(256), {"kind": "values"}, E) is None)
ck("values: wrong length", "2 numbers" in (compare((1, 2), (1, 2, 3), {"kind": "values"}, E) or ""))
ck("values: wrong number", compare((1, 2, 4), (1, 2, 3), {"kind": "values"}, E) is not None)
ck("values: tolerance", compare((1, 2, 3.4), (1, 2, 3), {"kind": "values", "tol": 0.5}, E) is None)
ck("values: not numbers", "numbers" in (compare("abc", (1, 2, 3), {"kind": "values"}, E) or ""))
ck("values: reversed with bgr", "BGR" in (compare((3, 2, 1), (1, 2, 3), {"kind": "values", "bgr": True}, E) or ""))
ck("values: reversed without bgr", "BGR" not in (compare((3, 2, 1), (1, 2, 3), {"kind": "values"}, E) or ""))
ck("none accepts anything", compare(object(), 1, {"kind": "none"}, E) is None)
json.dumps([bad, count[0]])
`;
const runCmp = () => JSON.parse(py.runPython(CMP_PY)) as [string[], number];

/** How many things the harness gets wrong (solutions refused, bad answers accepted). 0 for the real harness. */
function battery(firstOnly = false): number {
    let bad = 0;
    const miss = (accepted: boolean) => {
        if (accepted) bad++;
        return firstOnly && bad > 0;
    };
    for (const [id, , code] of WRONG) {
        const r = play(id, code);
        if (miss(r.passed || r.error.startsWith("Internal error"))) return bad;
    }
    for (const m of missions) {
        if (miss(!play(m.id, m.solution).passed)) return bad;
        if (miss(play(m.id, m.starter).passed)) return bad;
        if (miss(snapshotRun(m.id).passed)) return bad;
    }
    return bad;
}

async function main() {
    const t0 = Date.now();
    await boot();
    const loaded = Date.now() - t0;
    const version = py.runPython("cv2.__version__") as string;
    eq("OpenCV major version", version.split(".")[0], "4");

    // ---------- the missions as data ----------
    const ids = missions.map((m) => m.id);
    eq("ids are unique", new Set(ids).size, ids.length);
    eq("worlds", WORLDS.length, 7);
    for (let w = 0; w < WORLDS.length; w++) {
        const n = missions.filter((m) => m.world === w).length;
        if (n < 4) fail(`world ${w + 1} has only ${n} missions`);
        eq(`world ${w + 1} starts at its first mission`, missions[worldStart(w)].world, w);
    }
    eq("missions are in world order", missions.every((m, i) => i === 0 || m.world >= missions[i - 1].world), true);
    py.runPython("import json");
    const sceneNames = JSON.parse(py.runPython("json.dumps(list(SCENES))")) as string[];
    for (const m of missions) {
        const all = [m.id, m.title, m.story, m.goal, m.hint, m.learned, m.starter, m.solution, m.quiz.question, ...m.quiz.options].join("\n");
        if (new Set(m.quiz.options).size !== 3) fail(`${m.id}: the quiz needs 3 different options`);
        if (!(m.quiz.answer >= 0 && m.quiz.answer < 3)) fail(`${m.id}: the quiz answer is not an option`);
        if (!/result\s*=/.test(m.solution)) fail(`${m.id}: the solution never sets result`);
        if (!m.hint || !m.story || !m.goal || !m.learned || !m.icon) fail(`${m.id}: a text is empty`);
        if (all.includes("—") || all.includes("\r")) fail(`${m.id}: has an em-dash or a CR`);
        if (m.starter.includes("\t")) fail(`${m.id}: tab in the starter`);
        if (!sceneNames.includes(m.scene)) fail(`${m.id}: unknown scene ${m.scene}`);
        if (m.starter.trim() === m.solution.trim()) fail(`${m.id}: the starter is the solution`);
    }
    eq("rank at 0", rankFor(0, missions.length).title, "Newbie");
    eq("rank at the end", rankFor(missions.length, missions.length).title, "Vision Master");
    const starts = WORLDS.map((_, w) => worldStart(w));
    for (const r of RANKS) if (r.from > 0 && !starts.includes(r.from)) fail(`rank ${r.title} does not start at a world`);
    if (CHEATSHEET.length < 8) fail("the cheat sheet is short");
    for (const s of CHEATSHEET) for (const [code, what] of s.rows) if (!code || !what || (code + what).includes("—")) fail(`cheat sheet: bad row in ${s.title}`);

    // ---------- the functions the missions use really have the signatures we teach (read from the real cv2 docs strings) ----------
    py.globals.set("_names", JSON.stringify(CHEATSHEET.flatMap((s) => s.rows.map((r) => r[0]))));
    const sig = JSON.parse(
        py.runPython(`
doc = lambda f: (getattr(cv2, f).__doc__ or "")
checks = {
    "resize dsize": "dsize" in doc("resize") and "fx" in doc("resize"),
    "getRotationMatrix2D": doc("getRotationMatrix2D").startswith("getRotationMatrix2D(center, angle, scale)"),
    "warpAffine dsize": "dsize" in doc("warpAffine"),
    "getPerspectiveTransform": doc("getPerspectiveTransform").startswith("getPerspectiveTransform(src, dst"),
    "warpPerspective": "dsize" in doc("warpPerspective"),
    "findContours returns two values": "-> contours, hierarchy" in doc("findContours"),
    "boundingRect": "-> retval" in doc("boundingRect"),
    "approxPolyDP": "approxPolyDP(curve, epsilon, closed" in doc("approxPolyDP"),
    "threshold returns retval, dst": "-> retval, dst" in doc("threshold"),
    "adaptiveThreshold": "adaptiveThreshold(src, maxValue, adaptiveMethod, thresholdType, blockSize, C" in doc("adaptiveThreshold"),
    "HoughLinesP": "minLineLength" in doc("HoughLinesP") and "maxLineGap" in doc("HoughLinesP"),
    "HoughCircles": "HoughCircles(image, method, dp, minDist" in doc("HoughCircles"),
    "matchTemplate": "matchTemplate(image, templ, method" in doc("matchTemplate"),
    "minMaxLoc": "-> minVal, maxVal, minLoc, maxLoc" in doc("minMaxLoc"),
    "calcHist": "calcHist(images, channels, mask, histSize, ranges" in doc("calcHist"),
    "createCLAHE": "createCLAHE([, clipLimit[, tileGridSize" in doc("createCLAHE"),
    "bilateralFilter": "bilateralFilter(src, d, sigmaColor, sigmaSpace" in doc("bilateralFilter"),
    "filter2D": "filter2D(src, ddepth, kernel" in doc("filter2D"),
    "GaussianBlur": "GaussianBlur(src, ksize, sigmaX" in doc("GaussianBlur"),
    "medianBlur": "medianBlur(src, ksize" in doc("medianBlur"),
    "inRange": "inRange(src, lowerb, upperb" in doc("inRange"),
    "putText": "putText(img, text, org, fontFace, fontScale, color" in doc("putText"),
    "rectangle": "rectangle(img, pt1, pt2, color" in doc("rectangle"),
    "Canny": "Canny(image, threshold1, threshold2" in doc("Canny"),
    "Sobel": "Sobel(src, ddepth, dx, dy" in doc("Sobel"),
    "morphologyEx": "morphologyEx(src, op, kernel" in doc("morphologyEx"),
    "flip": "flip(src, flipCode" in doc("flip"),
    "every cheat sheet function exists": all(hasattr(cv2, n) for n in sorted(set(__import__("re").findall(r"cv2\\.([A-Za-z0-9_]+)", " ".join(json.loads(_names)))))),
}
json.dumps(checks)
`),
    ) as Record<string, boolean>;
    for (const [k, v] of Object.entries(sig)) if (v !== true) fail(`docs: ${k}`);
    const sigCount = Object.keys(sig).length;

    // ---------- the pictures (checked in Python, against what the missions rely on) ----------
    const facts = JSON.parse(
        py.runPython(`
f = {}
for name in SCENES:
    a, a2, b = build_scene(name, 0), build_scene(name, 0), build_scene(name, 1)
    same = lambda x, y: np.array_equal(x, y) and np.asarray(x).dtype == np.asarray(y).dtype
    f[name + ": deterministic"] = all(same(a["vars"][k], a2["vars"][k]) for k in a["vars"])
    f[name + ": the hidden picture is different"] = any(not same(a["vars"][k], b["vars"][k]) for k in a["vars"])
    f[name + ": same variables in both"] = list(a["vars"]) == list(b["vars"])
    f[name + ": shown variables exist"] = all(k in a["vars"] for k in a["show"]) and all(_is_image(a["vars"][k]) for k in a["show"])
    f[name + ": uint8 pictures"] = all(a["vars"][k].dtype == np.uint8 for k in a["show"])
# the truth the checks lean on
for v in (0, 1):
    s = build_scene("balls", v)
    hsv = cv2.cvtColor(s["vars"]["img"], cv2.COLOR_BGR2HSV)
    m = cv2.inRange(hsv, np.array([40, 80, 80]), np.array([80, 255, 255]))
    g = s["truth"]["green_mask"]
    f["balls v%d: the green mask matches the drawing" % v] = int(((m > 0) & (g > 0)).sum()) / int(((m > 0) | (g > 0)).sum()) > 0.97
    s = build_scene("blobs", v)
    cs = cv2.findContours(s["vars"]["bw"], cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)[0]
    f["blobs v%d: shapes counted" % v] = len(cs) == s["truth"]["shapes"]
    f["blobs v%d: RETR_LIST counts the ring hole too" % v] = len(cv2.findContours(s["vars"]["bw"], cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)[0]) == s["truth"]["shapes"] + 1
    areas = sorted(cv2.contourArea(c) for c in cs)
    f["blobs v%d: one clear biggest shape" % v] = areas[-1] > 1.1 * areas[-2]
    s = build_scene("shelf", v)
    ox, oy = s["truth"]["pos"]
    f["shelf v%d: the logo is where the truth says" % v] = bool((s["vars"]["gray"][oy:oy + 24, ox:ox + 24].astype(int) - s["vars"]["tpl"].astype(int)).std() < 6)
    s = build_scene("specks", v)
    f["specks v%d: there are specks" % v] = int((s["vars"]["bw"] != s["truth"]["clean"]).sum()) >= 20
    s = build_scene("holes", v)
    f["holes v%d: there are holes" % v] = int((s["vars"]["bw"] != s["truth"]["clean"]).sum()) >= 20
    s = build_scene("saltpepper", v)
    f["saltpepper v%d: about 6 percent noise" % v] = 0.03 < float((s["vars"]["img"] != s["truth"]["clean"]).any(axis=2).mean()) < 0.09
f["blobs: the counts differ between the pictures"] = build_scene("blobs", 0)["truth"] != build_scene("blobs", 1)["truth"]
f["coins: the counts differ between the pictures"] = build_scene("coins", 0)["truth"] != build_scene("coins", 1)["truth"]
f["discs: the counts differ between the pictures"] = build_scene("discs", 0)["truth"] != build_scene("discs", 1)["truth"]
f["doc: the hidden picture has other corners"] = not np.array_equal(build_scene("doc", 0)["vars"]["pts"], build_scene("doc", 1)["vars"]["pts"])
f["shapes: the hidden picture has another size"] = build_scene("shapes", 0)["vars"]["img"].shape != build_scene("shapes", 1)["vars"]["img"].shape
json.dumps(f)
`),
    ) as Record<string, unknown>;
    for (const [k, v] of Object.entries(facts)) if (v !== true) fail(`picture: ${k}`);
    const factCount = Object.keys(facts).length;

    // ---------- the comparison, on its own ----------
    const cmp = runCmp();
    for (const b of cmp[0]) fail(`compare: ${b}`);
    const cmpCount = cmp[1];

    // ---------- every mission ----------
    py.globals.set("_mj", JSON.stringify(missions.map((m) => [m.id, m.solution, m.scene])));
    const differs = JSON.parse(
        py.runPython(`
out = {}
for _id, _sol, _scene in json.loads(_mj):
    a = _run_code(_sol, _scene, 0)[0]["result"]
    b = _run_code(_sol, _scene, 1)[0]["result"]
    a, b = np.asarray(a), np.asarray(b)
    out[_id] = a.shape != b.shape or not np.array_equal(a, b)
json.dumps(out)
`),
    ) as Record<string, boolean>;
    for (const m of missions) if (differs[m.id] !== true) fail(`${m.id}: the right answer is the same on both pictures, so a typed-in answer would pass`);
    for (const m of missions) {
        const s = play(m.id, m.starter);
        if (s.passed) fail(`${m.id}: the starter already passes`);
        else if (s.error) fail(`${m.id}: the starter crashes: ${s.error}`);
        else if (!s.message) fail(`${m.id}: the starter fails without a message`);
        if (!s.got && s.text === null) fail(`${m.id}: the starter result is not shown`);
        if (s.inputs.length === 0) fail(`${m.id}: no input picture is shown`);

        const r = play(m.id, m.solution);
        if (!r.passed) fail(`${m.id}: the solution fails: ${r.error || r.message}`);
        if (!r.got && r.text === null) fail(`${m.id}: the solution result is not shown`);
        if (m.check.kind !== "int" && m.check.kind !== "values" && m.check.kind !== "number" && m.check.kind !== "lines" && !r.want) fail(`${m.id}: no target picture is shown`);
        if (r.vars.length === 0) fail(`${m.id}: the variables are not listed`);

        const h = snapshotRun(m.id);
        if (h.passed) fail(`${m.id}: an answer copied from the visible picture passes`);
        else if (!h.message.startsWith("It works on the picture you can see") && !h.message.includes("is not the number")) {
            // a copied picture of another size or a copied number fails in a different, equally good way: it must at least not pass and say something
            if (!h.message && !h.error) fail(`${m.id}: the copied answer is rejected without a word`);
        }
    }

    // ---------- wrong answers and alternatives ----------
    for (const [id, why, code] of WRONG) {
        const r = play(id, code);
        if (r.passed) fail(`${id}: this wrong answer passes (${why})`);
        else if (!r.error && !r.message) fail(`${id}: the wrong answer (${why}) is rejected without a word`);
        else if (r.error.startsWith("Internal error")) fail(`${id}: the wrong answer (${why}) breaks the checker: ${r.error}`);
    }
    for (const [id, why, code] of ALSO_RIGHT) {
        const r = play(id, code);
        if (!r.passed) fail(`${id}: a correct answer (${why}) is refused: ${r.error || r.message}`);
    }

    // ---------- the messages ----------
    let msgCount = 0;
    const eqm = (name: string, got: unknown, want: unknown) => {
        msgCount++;
        if (JSON.stringify(got) !== JSON.stringify(want)) fail(`${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
    };
    const msg = (id: string, code: string) => {
        const r = play(id, code);
        return r.error + r.message;
    };
    eqm("OpenCV 3 findContours is explained", /two values/.test(msg("count", byId("count").solution.replace("contours, hierarchy =", "_, contours, hierarchy ="))), true);
    eqm("RGB colour codes are explained", /BGR/.test(msg("gray", "result = cv2.cvtColor(img, cv2.COLOR_RGB2GRAY)")), true);
    eqm("swapped width and height are explained", /swapped/.test(msg("resize", byId("resize").starter)), true);
    eqm("BGR order of a pixel is explained", /BGR/.test(msg("pixel", "result = img[40, 60][::-1]")), true);
    eqm("changing the original is explained", /changed img itself/.test(msg("copy", byId("copy").starter)), true);
    eqm("a blue rectangle is explained", /blue/.test(msg("rectangle", "out = img.copy()\ncv2.rectangle(out, (20, 20), (90, 60), (255, 0, 0), 2)\nresult = out")), true);
    eqm("a wrong slice is explained", /rows/.test(msg("crop", byId("crop").starter)), true);
    eqm("INTER_NEAREST is explained", /INTER_NEAREST/.test(msg("enlarge", byId("enlarge").starter)), true);
    eqm("the signed Sobel type is explained", /CV_64F/.test(msg("sobel", byId("sobel").starter)), true);
    eqm("RETR_EXTERNAL is explained", /RETR_EXTERNAL/.test(msg("count", byId("count").starter)), true);
    eqm("the specks are explained", /specks of dust/.test(msg("coins", byId("coins").starter)), true);
    eqm("len(circles) is explained", /shape\[1\]/.test(msg("circles", byId("circles").starter)), true);
    eqm("min_loc is explained", /min_loc/.test(msg("template", byId("template").starter)), true);
    eqm("an inverted mask is explained", /upside down/.test(msg("threshold", byId("threshold").starter)), true);
    eqm("an empty mask is explained", /completely black/.test(msg("hsv-mask", byId("hsv-mask").starter)), true);
    eqm("a float picture is explained", /uint8/.test(msg("gray", "result = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(float)")), true);
    eqm("a wrong argument type is explained", /OpenCV is picky/.test(msg("gaussian", "result = cv2.GaussianBlur(img, 7, 0)")), true);
    eqm("None from HoughLinesP is explained", /returned None/.test(msg("lines", "result = None")), true);
    eqm("imread is explained", /no image files/.test(msg("gray", "img2 = cv2.imread('a.png')\nresult = img")), true);
    eqm("imshow is explained", /window cannot open/.test(msg("gray", "cv2.imshow('x', img)\nresult = img")), true);
    eqm("the line number of an error", /^line 3:/.test(play("gray", "x = 1\ny = 2\nresult = img.nope()").error), true);
    eqm("a syntax error", /^line 1: SyntaxError/.test(play("gray", "result = cv2.cvtColor(").error), true);
    eqm("forgetting result", /variable called result/.test(msg("gray", "x = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)")), true);
    eqm("print output is returned", play("gray", 'print("hello")\nresult = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)').output, "hello\n");
    eqm("the input picture is shown", play("gray", "result = img").inputs.map((t) => [t.name, t.w, t.h]), [["img", 160, 120]]);
    eqm("two inputs are shown for the template mission", play("template", "result = (0, 0)").inputs.map((t) => t.name), ["gray", "tpl"]);
    eqm("the variables are described", play("gray", "result = img").vars[0], "img: array, shape (120, 160, 3), dtype uint8");
    eqm("a picture result is a PNG", Buffer.from(play("gray", "result = img").got?.png ?? "", "base64").subarray(1, 4).toString(), "PNG");
    eqm("the target picture is shown", play("gray", "result = img").want?.w, 160);
    eqm("a number result is shown as text", play("count", "result = 3").text, "3");
    eqm("an array result is shown as text", play("pixel", "result = img[0, 0]").text?.startsWith("array (3,)"), true);
    eqm("the detected lines are drawn", play("lines", byId("lines").solution).got?.name, "your lines");
    eqm("a crash on the hidden picture is reported", /second picture/.test(play("gray", "result = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)\nif img.shape[0] != 120:\n    raise ValueError('x')").error), true);
    eqm("the hidden picture message", /second picture/.test(snapshotRun("gray").message), true);
    eqm("a comment with a banned word is fine", play("gray", "# COLOR_RGB2GRAY is wrong, imread too\nresult = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)").passed, true);
    eqm("the player may import cv2 again", play("gray", "import cv2 as c\nresult = c.cvtColor(img, c.COLOR_BGR2GRAY)").passed, true);
    eqm("the peek call", (JSON.parse(py.runPython(`handle_json('{"op": "peek", "scene": "shelf"}')`)) as { inputs: unknown[] }).inputs.length, 2);

    // ---------- OpenCV failures that Python cannot catch (fatal in Pyodide): described for the player, and the worker restarts ----------
    let crashCount = 0;
    const writeErr = process.stderr.write.bind(process.stderr);
    process.stderr.write = (() => true) as typeof process.stderr.write; // Pyodide prints every fatal error to stderr
    for (const [id, why, code, line, re] of CRASHES) {
        try {
            const r = play(id, code);
            fail(`${id}: this answer (${why}) should stop OpenCV, but it returned: ${r.error || r.message || r.passed}`);
        } catch (e) {
            if (!(e instanceof FatalError)) throw e;
            const d = describeFatal(e.message, Number((globalThis as { ocvLine?: number }).ocvLine ?? 0));
            crashCount++;
            if (d.line !== line) fail(`${id}: the crash (${why}) reports line ${d.line}, want ${line}`);
            if (!re.test(d.text)) fail(`${id}: the crash (${why}) is explained as: ${d.text}`);
            if (!/^line \d+: OpenCV stopped/.test(d.text) || d.text.length > 600) fail(`${id}: the crash text looks wrong: ${d.text}`);
            await boot();
        }
    }
    process.stderr.write = writeErr;
    const fd = describeFatal("Pyodide has suffered a fatal error.\nCppException cv::Exception: OpenCV(4.9.0) /root/x/smooth.dispatch.cpp:294: error: (-215:Assertion failed) ksize.width % 2 == 1 in function 'createGaussianKernels'\n", 7);
    eq("describeFatal on a sample", [fd.line, /^line 7: OpenCV stopped: \(-215:Assertion failed\) ksize.width % 2 == 1/.test(fd.text), /odd number/.test(fd.text)], [7, true, true]);
    eq("describeFatal without a line", describeFatal("something odd").line, null);

    // ---------- the tests themselves must be able to fail: break the harness and see the battery notice ----------
    eq("the battery is clean on the real harness", battery(), 0);
    const mutants: [string, string, string][] = [
        ["every picture matches", "def _metric(got, want, kind, tol):\n", "def _metric(got, want, kind, tol):\n    return True\n"],
        ["only the visible picture is tried", "for variant in (0, 1):", "for variant in (0,):"],
        ["changes to the original are ignored", 'if not np.array_equal(ns[name], orig[name]) or ns[name].dtype != orig[name].dtype or ns[name].shape != orig[name].shape:', "if False:"],
        ["the dtype is not checked", "if got.dtype != np.uint8:", "if False:"],
        ["the size is not checked", "    if got.shape != want.shape:\n        swapped", "    if False:\n        swapped"],
        ["forbidden code is allowed", "if re.search(pattern, plain):", "if False:"],
        ["the numbers are never different", "if np.allclose(g, w, atol=tol, rtol=0):", "if True:"],
        ["a wrong count is fine", "if float(got) != int(float(got)) or int(got) != int(want):", "if False:"],
        ["the extra checks are skipped", 'if problem is None and chk.get("extra"):', "if False:"],
        ["the mask overlap is ignored", "return True if union == 0 else (int((a & b).sum()) / union) >= tol", "return True"],
        ["the length of a list is ignored", "    if len(g) != len(w):", "    if False:"],
        ["the channel count is ignored", "if want.ndim == 3 and got.ndim == 2:", "if False:"],
        ["the exact mode allows any difference", "    if tol <= 0:\n        return not diff.any()", "    if tol <= 0:\n        return True"],
    ];
    let killed = 0;
    for (const [what, from, to] of mutants) {
        if (!HARNESS.includes(from)) {
            fail(`mutant "${what}": the text to break was not found`);
            continue;
        }
        py.runPython(HARNESS.replace(from, to));
        let cmpBad = 0;
        try {
            cmpBad = runCmp()[0].length;
        } catch {
            cmpBad = 1; // the comparison crashed: also noticed
        }
        const bad = battery(true) + cmpBad;
        if (bad === 0) fail(`mutant "${what}": the tests did not notice`);
        else killed++;
    }
    py.runPython(HARNESS);
    eq("the battery is clean again after the mutants", battery(), 0);

    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    if (failed) {
        console.log(`${failed} check(s) failed (${secs} s)`);
        process.exit(1);
    }
    console.log(
        `all good: ${missions.length} missions in ${WORLDS.length} worlds: every starter fails without an error, every solution passes on the visible and hidden picture, ` +
            `${missions.length} answers copied from the visible picture are caught, ${WRONG.length} wrong answers rejected, ${ALSO_RIGHT.length} alternative answers accepted, ` +
            `${crashCount} OpenCV crashes explained, ${sigCount} OpenCV signatures read from the real docs strings, ${factCount} picture facts, ${cmpCount} comparison checks, ${msgCount} message checks, ` +
            `${killed}/${mutants.length} harness mutants caught (OpenCV ${version} loaded in ${(loaded / 1000).toFixed(1)} s, total ${secs} s)`,
    );
}

main().catch((e) => {
    console.log(`✗ the test crashed: ${e instanceof Error ? e.stack : e}`);
    process.exit(1);
});
