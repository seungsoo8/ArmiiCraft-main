/*
    Armii Project: Layer Exporter & Coordinate Generator (Fixed)
    기능: 레이어별 자동 크롭 저장 + 좌표 JSON 생성
*/

// [1] JSON 폴리필 (포토샵 구버전 대응을 위해 맨 위에 배치)
if (typeof JSON !== 'object') {
    JSON = {};
}
(function () {
    'use strict';
    var rx_escapable = /[\\\"\u0000-\u001f\u007f-\u009f\u00ad\u0600-\u0604\u070f\u17b4\u17b5\u200c-\u200f\u2028-\u202f\u2060-\u206f\ufeff\ufff0-\uffff]/g;
    function quote(string) {
        rx_escapable.lastIndex = 0;
        return rx_escapable.test(string) ? '"' + string.replace(rx_escapable, function (a) {
            var c = { '\b': '\\b', '\t': '\\t', '\n': '\\n', '\f': '\\f', '\r': '\\r', '"': '\\"', '\\': '\\\\' }[a];
            return typeof c === 'string' ? c : '\\u' + ('0000' + a.charCodeAt(0).toString(16)).slice(-4);
        }) + '"' : '"' + string + '"';
    }
    JSON.stringify = function (obj) {
        var t = typeof (obj);
        if (t !== "object" || obj === null) {
            if (t === "string") obj = quote(obj);
            return String(obj);
        } else {
            var n, v, json = [], arr = (obj && obj.constructor === Array);
            for (n in obj) {
                v = obj[n]; t = typeof (v);
                if (t === "string") v = quote(v);
                else if (t === "object" && v !== null) v = JSON.stringify(v);
                json.push((arr ? "" : '"' + n + '":') + String(v));
            }
            return (arr ? "[" : "{") + String(json) + (arr ? "]" : "}");
        }
    };
}());

// [2] 메인 로직 시작
var originalUnit = app.preferences.rulerUnits;
app.preferences.rulerUnits = Units.PIXELS; // [수정] 무조건 픽셀 단위로 고정

var doc = app.activeDocument;
var exportPath = Folder.selectDialog("파일을 저장할 폴더를 선택하세요.");

if (exportPath != null) {
    // 모든 레이어(레이어셋 포함)를 순회하며 추출하기 위해 함수화
    var data = {
        canvasWidth: doc.width.value,
        canvasHeight: doc.height.value,
        layers: []
    };

    var pngOptions = new PNGSaveOptions();
    pngOptions.compression = 9;

    function processLayers(layersOrDoc) {
        var items = layersOrDoc.layers;
        for (var i = 0; i < items.length; i++) {
            var layer = items[i];

            if (layer.typename === "LayerSet") {
                processLayers(layer); // 폴더면 안으로 들어감
                continue;
            }

            if (!layer.visible || layer.kind != LayerKind.NORMAL) continue;

            var bounds = layer.bounds;
            var x = bounds[0].value;
            var y = bounds[1].value;
            var width = bounds[2].value - x;
            var height = bounds[3].value - y;

            data.layers.push({
                name: layer.name,
                x: Math.round(x),
                y: Math.round(y),
                width: Math.round(width),
                height: Math.round(height)
            });

            // 추출 및 크롭 과정
            var tempDoc = app.documents.add(doc.width, doc.height, doc.resolution, "Temp", NewDocumentMode.RGB, DocumentFill.TRANSPARENT);
            app.activeDocument = doc;
            layer.duplicate(tempDoc, ElementPlacement.PLACEATBEGINNING);

            app.activeDocument = tempDoc;
            tempDoc.trim(TrimType.TRANSPARENT);

            var saveFile = new File(exportPath + "/" + layer.name + ".png");
            tempDoc.saveAs(saveFile, pngOptions, true, Extension.LOWERCASE);
            tempDoc.close(SaveOptions.DONOTSAVECHANGES);

            app.activeDocument = doc;
        }
    }

    processLayers(doc);

    // [3] JSON 파일 쓰기
    var jsonFile = new File(exportPath + "/data.json");
    jsonFile.encoding = "UTF-8";
    jsonFile.open("w");
    jsonFile.write(JSON.stringify(data));
    jsonFile.close();

    app.preferences.rulerUnits = originalUnit; // [수정] 원래 단위로 복구
    alert("성공적으로 저장되었습니다!\n모든 좌표가 '픽셀(Pixel)' 단위로 추출되었습니다.");
}