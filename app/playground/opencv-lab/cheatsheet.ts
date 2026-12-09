// The "Cheat sheet" tab: the functions of the missions, each with a one-line reminder. Rows are [code, what it does].

export type CheatSection = { title: string; rows: [string, string][] };

export const CHEATSHEET: CheatSection[] = [
    {
        title: "Pictures are arrays",
        rows: [
            ["img.shape", "(height, width, channels). A gray picture has no channels."],
            ["img.dtype", "usually uint8: whole numbers 0 to 255"],
            ["img[row, col]", "one pixel, as [blue, green, red]. Row is y, column is x."],
            ["img[y1:y2, x1:x2]", "crop. The end is not included. It is a view."],
            ["img.copy()", "a separate picture. Copy before you draw or paint."],
        ],
    },
    {
        title: "Colour",
        rows: [
            ["cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)", "to gray. Use BGR codes: OpenCV stores colours as BGR."],
            ["cv2.cvtColor(img, cv2.COLOR_BGR2HSV)", "to hue, saturation, value. H goes 0 to 179."],
            ["cv2.inRange(hsv, lower, upper)", "mask: 255 inside the range, 0 outside"],
            ["cv2.bitwise_and(img, img, mask=mask)", "keep only the pixels under the mask"],
            ["b, g, r = cv2.split(img)", "three gray pictures. cv2.merge([b, g, r]) joins them."],
        ],
    },
    {
        title: "Drawing (draws in place, use a copy)",
        rows: [
            ["cv2.rectangle(img, (x1, y1), (x2, y2), (0, 0, 255), 2)", "red rectangle, 2 px. Thickness -1 fills."],
            ["cv2.circle(img, (x, y), r, color, -1)", "filled circle"],
            ["cv2.line(img, (x1, y1), (x2, y2), color, 3)", "line"],
            ["cv2.putText(img, 'OK', (x, y), cv2.FONT_HERSHEY_SIMPLEX, 1, color, 2)", "text. (x, y) is the bottom-left corner."],
        ],
    },
    {
        title: "Geometry",
        rows: [
            ["cv2.resize(img, (w, h), interpolation=cv2.INTER_AREA)", "size is (width, height). AREA to shrink."],
            ["cv2.resize(img, None, fx=3, fy=3, interpolation=cv2.INTER_NEAREST)", "scale factors. NEAREST keeps hard edges."],
            ["M = cv2.getRotationMatrix2D((cx, cy), angle, scale)", "angle in degrees, counter-clockwise"],
            ["cv2.warpAffine(img, M, (w, h))", "apply a 2x3 matrix. Size is (width, height)."],
            ["cv2.flip(img, 1)", "1 mirrors left-right, 0 upside down, -1 both"],
            ["M = cv2.getPerspectiveTransform(src4, dst4)", "four float32 points each, same order"],
            ["cv2.warpPerspective(img, M, (w, h))", "the straightened view"],
        ],
    },
    {
        title: "Filtering",
        rows: [
            ["cv2.GaussianBlur(img, (7, 7), 0)", "smooth. The kernel size must be odd."],
            ["cv2.medianBlur(img, 3)", "removes salt-and-pepper noise. One odd number."],
            ["cv2.bilateralFilter(img, 9, 75, 75)", "smooth but keep edges"],
            ["cv2.filter2D(img, -1, kernel)", "your own kernel, np.float32"],
        ],
    },
    {
        title: "Thresholds and edges",
        rows: [
            ["ret, bw = cv2.threshold(gray, 127, 255, cv2.THRESH_BINARY)", "returns TWO values"],
            ["cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)", "Otsu picks the threshold"],
            ["cv2.adaptiveThreshold(gray, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 31, 10)", "threshold per neighbourhood"],
            ["cv2.Sobel(gray, cv2.CV_64F, 1, 0, ksize=3)", "gradient in x. Then cv2.convertScaleAbs(...)."],
            ["cv2.Canny(blur, 50, 150)", "thin edges. Blur first."],
        ],
    },
    {
        title: "Morphology and contours",
        rows: [
            ["kernel = np.ones((3, 3), np.uint8)", "a 3 by 3 square"],
            ["cv2.erode(bw, kernel) / cv2.dilate(bw, kernel)", "shrink / grow the white areas"],
            ["cv2.morphologyEx(bw, cv2.MORPH_OPEN, kernel)", "opening: removes white specks"],
            ["cv2.morphologyEx(bw, cv2.MORPH_CLOSE, kernel)", "closing: fills black holes"],
            ["contours, hierarchy = cv2.findContours(bw, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)", "OpenCV 4 returns TWO values. White on black."],
            ["cv2.contourArea(c)", "area inside a contour"],
            ["cv2.boundingRect(c)", "(x, y, w, h)"],
            ["cv2.approxPolyDP(c, 0.04 * cv2.arcLength(c, True), True)", "a simpler polygon. len() is the number of corners."],
        ],
    },
    {
        title: "Finding things",
        rows: [
            ["cv2.HoughLinesP(edges, 1, np.pi / 180, 30, minLineLength=30, maxLineGap=10)", "segments (n, 1, 4), or None"],
            ["cv2.HoughCircles(blur, cv2.HOUGH_GRADIENT, 1, 25, param1=100, param2=20, minRadius=8, maxRadius=30)", "shape (1, n, 3), or None"],
            ["res = cv2.matchTemplate(gray, tpl, cv2.TM_CCOEFF_NORMED)", "score for every position"],
            ["min_val, max_val, min_loc, max_loc = cv2.minMaxLoc(res)", "max_loc is the best match (min_loc for TM_SQDIFF)"],
        ],
    },
    {
        title: "Histograms",
        rows: [
            ["cv2.calcHist([gray], [0], None, [256], [0, 256])", "pixel counts per brightness, shape (256, 1)"],
            ["cv2.equalizeHist(gray)", "spread the brightness over 0 to 255"],
            ["cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8)).apply(gray)", "local contrast"],
        ],
    },
];
