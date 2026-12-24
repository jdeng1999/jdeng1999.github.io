/**
 * code-copy.ts
 *
 * Attaches interactive copy-to-clipboard buttons to markdown code fences
 * and deep anchor links to article section headings.
 */

let codeToolbarFrame = 0;
let codeToolbarCleanup: (() => void) | null = null;

function updateCodeToolbarStuckState(shells: HTMLElement[]) {
  for (const shell of shells) {
    const toolbar = shell.querySelector<HTMLElement>(".code-block-toolbar");
    if (!toolbar) continue;

    const stickTop = parseFloat(getComputedStyle(toolbar).top) || 0;
    const rect = shell.getBoundingClientRect();
    const toolbarHeight = toolbar.getBoundingClientRect().height;
    shell.classList.toggle(
      "is-code-toolbar-stuck",
      rect.top < stickTop && rect.bottom > stickTop + toolbarHeight
    );
  }
}

function setupCodeToolbarStuckState() {
  codeToolbarCleanup?.();
  codeToolbarCleanup = null;
  if (codeToolbarFrame) {
    cancelAnimationFrame(codeToolbarFrame);
    codeToolbarFrame = 0;
  }

  const shells = Array.from(
    document.querySelectorAll<HTMLElement>(".code-block-shell")
  );
  if (shells.length === 0) return;

  const update = () => {
    codeToolbarFrame = 0;
    updateCodeToolbarStuckState(shells);
  };
  const schedule = () => {
    if (!codeToolbarFrame) codeToolbarFrame = requestAnimationFrame(update);
  };

  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule, { passive: true });
  const classObserver =
    typeof MutationObserver !== "undefined"
      ? new MutationObserver(schedule)
      : null;
  classObserver?.observe(document.body, {
    attributes: true,
    attributeFilter: ["class"],
  });

  codeToolbarCleanup = () => {
    window.removeEventListener("scroll", schedule);
    window.removeEventListener("resize", schedule);
    classObserver?.disconnect();
    if (codeToolbarFrame) {
      cancelAnimationFrame(codeToolbarFrame);
      codeToolbarFrame = 0;
    }
  };

  update();
}

export function addHeadingLinks() {
  const headings = Array.from(
    document.querySelectorAll<HTMLElement>("h2, h3, h4, h5, h6")
  );
  for (const heading of headings) {
    if (heading.querySelector(".heading-link")) continue;

    heading.classList.add("group");
    const link = document.createElement("a");
    link.className =
      "heading-link ms-2 no-underline opacity-75 md:opacity-0 md:group-hover:opacity-100 md:focus:opacity-100";
    link.href = "#" + heading.id;

    const span = document.createElement("span");
    span.ariaHidden = "true";
    span.innerText = "#";
    link.appendChild(span);
    link.ariaLabel = "link to heading";
    heading.appendChild(link);
  }
}

/**
 * Wheel/trackpad scrolling over a code block is eased toward the target
 * position instead of jumping with the raw wheel delta. Touch scrolling
 * keeps the browser's native momentum, so only wheel input is damped.
 */
function attachDampedHorizontalScroll(codeBlock: HTMLPreElement) {
  if (codeBlock.dataset.dampedScroll === "true") return;
  codeBlock.dataset.dampedScroll = "true";

  let target = codeBlock.scrollLeft;
  let frame = 0;

  const maxScroll = () =>
    Math.max(0, codeBlock.scrollWidth - codeBlock.clientWidth);

  const tick = () => {
    const max = maxScroll();
    target = Math.max(0, Math.min(max, target));
    const diff = target - codeBlock.scrollLeft;

    if (Math.abs(diff) < 0.5) {
      codeBlock.scrollLeft = target;
      frame = 0;
      return;
    }

    codeBlock.scrollLeft += diff * 0.16;
    frame = requestAnimationFrame(tick);
  };

  codeBlock.addEventListener(
    "wheel",
    event => {
      if (maxScroll() < 1) return;

      const horizontal = Math.abs(event.deltaX) > Math.abs(event.deltaY);
      if (!horizontal && !event.shiftKey) return;

      event.preventDefault();
      if (!frame) target = codeBlock.scrollLeft;

      const unit =
        event.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? 16
          : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
            ? codeBlock.clientWidth
            : 1;
      const delta = (horizontal ? event.deltaX : event.deltaY) * unit;
      target += delta;

      if (!frame) frame = requestAnimationFrame(tick);
    },
    { passive: false }
  );
}

/**
 * Adds a quiet, non-selectable line-number gutter to Shiki code blocks.
 * The gutter lives beside the code so it stays fixed during horizontal scroll,
 * and numbers every physical line including blank ones.
 */
function addLineNumbers(codeBlock: HTMLPreElement) {
  if (codeBlock.dataset.lineNumbers === "true") return;

  const lines = Array.from(
    codeBlock.querySelectorAll<HTMLElement>("code > .line")
  );
  if (lines.length === 0) return;

  codeBlock.dataset.lineNumbers = "true";
  const digits = String(lines.length).length;
  codeBlock.style.setProperty("--ln-digits", String(Math.max(2, digits)));

  // Newline text nodes between block-level `.line` elements would create extra
  // anonymous line boxes, doubling the visible line spacing.
  const code = codeBlock.querySelector("code");
  if (code) {
    Array.from(code.childNodes).forEach(node => {
      if (node.nodeType === Node.TEXT_NODE && !node.textContent?.trim()) {
        node.remove();
      }
    });
  }

  const gutter = document.createElement("div");
  gutter.className = "code-line-gutter";
  gutter.setAttribute("aria-hidden", "true");
  lines.forEach((_, index) => {
    const number = document.createElement("span");
    number.textContent = String(index + 1);
    gutter.appendChild(number);
  });

  codeBlock.classList.add("has-code-gutter");
  codeBlock.prepend(gutter);
}

export function attachCopyButtons() {
  const lang = document.documentElement.lang || "en";
  const copyLabel = lang.startsWith("zh") ? "复制代码" : "Copy code";
  const copiedLabel = lang.startsWith("zh") ? "已复制" : "Copied";

  const copyIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="14" height="14" x="8" y="8" rx="2"></rect><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"></path></svg>`;
  // Shifted 0.5px down inside the viewBox so its ink bounds are symmetric.
  const checkIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6.5 9 17.5 4 12.5"></path></svg>`;

  const codeBlocks = Array.from(
    document.querySelectorAll<HTMLPreElement>("pre")
  );
  codeBlocks.forEach(attachDampedHorizontalScroll);
  codeBlocks.forEach(addLineNumbers);

  const unattachedCodeBlocks = codeBlocks.filter(
    cb => cb.dataset.copyAttached !== "true"
  );
  if (unattachedCodeBlocks.length === 0) {
    if (!document.querySelector(".code-block-shell")) {
      codeToolbarCleanup?.();
      codeToolbarCleanup = null;
    }
    return;
  }

  unattachedCodeBlocks.forEach(codeBlock => {
    const codeBlockStyle = getComputedStyle(codeBlock);
    const marginTop = codeBlockStyle.marginTop;
    const fileNameOffset = codeBlockStyle
      .getPropertyValue("--file-name-offset")
      .trim();
    const fileName = codeBlock.querySelector<HTMLElement>(
      ":scope > span.absolute"
    );
    const canCopy =
      typeof navigator !== "undefined" &&
      Boolean(navigator.clipboard?.writeText);

    if (!fileName && !canCopy) {
      codeBlock.dataset.copyAttached = "true";
      return;
    }

    const wrapper = document.createElement("div");
    wrapper.className = "code-block-shell";
    wrapper.style.position = "relative";
    if (marginTop && marginTop !== "0px") {
      wrapper.style.marginTop = marginTop;
      codeBlock.style.marginTop = "0px";
    }
    if (fileNameOffset) {
      wrapper.style.setProperty("--file-name-offset", fileNameOffset);
    }

    const toolbar = document.createElement("div");
    toolbar.className = "code-block-toolbar";

    let copyButton: HTMLButtonElement | null = null;
    if (canCopy) {
      copyButton = document.createElement("button");
      copyButton.className =
        "copy-code inline-flex size-7 items-center justify-center rounded-md cursor-pointer";
      copyButton.innerHTML = copyIcon;
      copyButton.setAttribute("aria-label", copyLabel);
      copyButton.setAttribute("type", "button");
    }

    if (fileName) {
      fileName.classList.remove(
        "absolute",
        "left-0",
        "-top-6",
        "left-2",
        "top-(--file-name-offset)"
      );
      fileName.classList.add("code-file-name");
      fileName.title = fileName.textContent?.trim() ?? "";
      toolbar.append(fileName);
    }

    if (copyButton) toolbar.append(copyButton);

    codeBlock.classList.add("has-code-chrome");
    codeBlock.dataset.copyAttached = "true";
    codeBlock.setAttribute("tabindex", "0");

    const parent = codeBlock.parentNode;
    parent?.insertBefore(wrapper, codeBlock);
    wrapper.append(toolbar, codeBlock);

    if (copyButton) {
      copyButton.addEventListener("click", async () => {
        const code = codeBlock.querySelector("code");
        const lines = code?.querySelectorAll<HTMLElement>(":scope > .line");
        const text = lines?.length
          ? Array.from(lines)
              .map(line => line.textContent ?? "")
              .join("\n")
          : code?.innerText;

        await navigator.clipboard.writeText(text ?? "");

        copyButton.innerHTML = checkIcon;
        copyButton.setAttribute("aria-label", copiedLabel);
        copyButton.dataset.copied = "true";
        setTimeout(() => {
          copyButton.innerHTML = copyIcon;
          copyButton.setAttribute("aria-label", copyLabel);
          delete copyButton.dataset.copied;
        }, 1500);
      });
    }
  });

  setupCodeToolbarStuckState();
}
