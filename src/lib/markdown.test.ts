import { describe, expect, it } from "vitest";
import { parseEmbed, renderMarkdown } from "./markdown";

describe("markdown preview (S-FUN-04, S-FUN-26)", () => {
  it("T-TXT-01 renders basic markdown", () => {
    const h = renderMarkdown("# Title\n\nSome *em* and `code`.\n");
    expect(h).toContain("<h1>Title</h1>");
    expect(h).toContain("<em>em</em>");
    expect(h).toContain("<code>code</code>");
  });
  it("T-TXT-02 raw HTML and script payloads are escaped, dangerous links dropped", () => {
    const h = renderMarkdown('<script>alert(1)</script>\n\n<img src=x onerror="alert(1)">\n\n[x](javascript:alert(1)) [y](vbscript:x) [z](file:///etc/passwd)\n');
    expect(h).not.toMatch(/<script|<img|<[^>]*\sonerror=/i); // escaped text may contain "onerror=", tags may not
    expect(h).not.toMatch(/href="(javascript|vbscript|file):/i);
    expect(h).toContain("&lt;script&gt;");
  });
});

describe("@embed lines (S-FUN-35)", () => {
  it("T-TXT-03 parseEmbed valid forms", () => {
    expect(parseEmbed("@embed code/plot.py#plot show=both")).toEqual({ path: "code/plot.py", name: "plot", show: "both" });
    expect(parseEmbed("@embed picture/flow.mmd")).toEqual({ path: "picture/flow.mmd", name: null, show: null });
    expect(parseEmbed("plain text")).toBeNull();
    expect(parseEmbed("@embedded")).toBeNull();
  });
  it("T-TXT-03 parseEmbed rejects bad paths/options", () => {
    for (const bad of ["@embed", "@embed ../x", "@embed other/x", "@embed code/../x", "@embed code", "@embed code/a show=all", "@embed code/a\\b", "@embed code/a#b#c"]) {
      expect(parseEmbed(bad), bad).toHaveProperty("error");
    }
  });
  it("T-TXT-04 embed renders as escaped placeholder block; invalid as warning", () => {
    const h = renderMarkdown("Intro\n\n@embed code/a<b>.py#x\n\n@embed ../etc\n");
    expect(h).toContain('class="embed"');
    expect(h).toContain("code/a&lt;b&gt;.py#x");
    expect(h).toContain("embed-error");
    expect(h).not.toContain("<b>");
  });
  it("T-TXT-04 embed line directly after a paragraph line ends the paragraph (C3-08)", () => {
    const h = renderMarkdown("Intro text\n@embed code/a.py\nmore\n");
    expect(h).toContain("<p>Intro text</p>");
    expect(h).toContain('class="embed"');
    expect(h).toContain("<p>more</p>");
  });
});
