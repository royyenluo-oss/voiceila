/** 打开新窗口打印商品条码（Code128），依赖 JsBarcode CDN */

/** 构建条码打印 HTML（纯函数，便于测试） */
export function buildBarcodePrintHtml(
  items: { code: string; title: string }[],
  storeName: string
): string {
  if (items.length === 0) return "";

  const rows = items
    .map(
      (it, i) => `
    <div class="label" style="page-break-inside:avoid;border:1px solid #ddd;padding:8px;margin:6px;text-align:center;width:45mm;display:inline-block;vertical-align:top;">
      <svg id="bc${i}"></svg>
      <div style="font-size:10px;margin-top:4px;">${escape(it.title)}</div>
      <div style="font-size:9px;color:#666;">${escape(it.code)}</div>
    </div>`
    )
    .join("");

  const codesJson = escapeScriptData(JSON.stringify(items.map((x) => x.code)));

  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>条码打印</title>
  <script src="https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js"></script>
  <style>
    body{font-family:system-ui,sans-serif;padding:8px;}
    @media print { .noprint{display:none;} }
  </style></head><body>
  <p class="noprint" style="font-size:12px;">${escape(storeName)} · 共 ${items.length} 张 · 打印后沿虚线裁剪</p>
  <div>${rows}</div>
  <script>
    var codes = ${codesJson};
    codes.forEach(function(code, i) {
      try {
        JsBarcode("#bc" + i, code, { format: "CODE128", width: 1.2, height: 40, displayValue: true, fontSize: 10, margin: 0 });
      } catch (e) {
        var p = document.createElement("p");
        p.style.color = "red";
        p.textContent = "条码生成失败:" + code;
        var target = document.getElementById("bc" + i);
        if (target) target.replaceWith(p);
      }
    });
    window.onload = function() { setTimeout(function(){ window.print(); }, 300); };
  </script>
  </body></html>`;
}

export function printProductBarcodes(
  items: { code: string; title: string }[],
  storeName: string
): void {
  if (typeof window === "undefined" || items.length === 0) return;
  const html = buildBarcodePrintHtml(items, storeName);
  const w = window.open("", "_blank");
  if (!w) return;
  w.document.open();
  w.document.write(html);
  w.document.close();
}

function escape(s: string) {
  return s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

/** 转义 script 元素内序列化数据，防止 </script> 注入和 JS 行分隔符断行 */
function escapeScriptData(s: string): string {
  return s
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}
