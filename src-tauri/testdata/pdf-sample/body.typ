#let ost-image(p) = layout(size => {
  let img = image(p)
  let m = measure(img)
  let s = if m.width > 0pt and m.height > 0pt { calc.min(1.0, size.width / m.width, size.height / m.height) } else { 1.0 }
  if s < 1.0 { image(p, width: m.width * s) } else { img }
})
#heading(level: 1)[#"The Book";];
#"Plain ";#emph[#"em";];#" ";#strong[#"strong";];#" ";#strike[#"gone";];#" ";#raw("code");#" \"quotes\" \\ back\\slash and Typst-looking text: #read(\"/etc/passwd\") $x$ @ref <lab> = not a heading.";#" ";#"Line two with a hard break";#linebreak();#"after it, a ";#link("https://example.org/a?b=1&c=%20")[#"link";];#" and a [bad link](javascript:x).";#parbreak();
#heading(level: 2)[#"Lists";];
#list(tight: true, [#"one";], [#"two";
#enum(tight: true, [#"nested";], [#"ordered";]);]);
#enum(start: 5, tight: false, [#"five";#parbreak();], [#"six";#parbreak();]);
#quote(block: true)[#"A quote";#parbreak();
#quote(block: true)[#"nested quote";#parbreak();];];
#table(columns: 3, align: (left, center, right), table.header([#"Left";], [#"Centre";], [#"Right";]), [#"a";], [#"b";], [#"c";]);
#raw("fn main() { println!(\"hi \\\"there\\\"\"); }", block: true, lang: "rust");
#line(length: 100%);
#ost-image("/0.png");
#ost-image("/1.svg");
#raw("<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"40\" height=\"20\"><rect width=\"40\" height=\"20\" fill=\"#888\"/></svg>", block: true, lang: "svg");
#ost-image("/2.svg");
#raw("print('part')", block: true, lang: "py");
#block(stroke: 0.5pt, inset: 4pt, width: 100%)[#emph[#"output: not available yet (code execution comes later)";]];
#"Embedded ";#emph[#"markdown";];#".";#parbreak();
#block(stroke: 0.5pt, inset: 4pt, width: 100%)[#emph[#"⧉ code/run.py — nested embed, not expanded";]];
#block(stroke: 0.5pt, inset: 4pt, width: 100%)[#emph[#"⧉ sheet/nums.csv — sheet embeds not rendered yet";]];
#pagebreak(weak: true);
#heading(level: 1)[#"Chapter";];
#"Text.";#parbreak();
#ost-image("/3.svg");
#pagebreak(weak: true);
#raw("plain\ttext", block: true, lang: "txt");
