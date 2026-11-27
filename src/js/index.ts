const noticeBoard = document.querySelector<HTMLElement>("[data-notice-board]");

if (noticeBoard) {
  const items = Array.from(
    noticeBoard.querySelectorAll<HTMLElement>(".home-notice-item")
  );

  if (items.length > 1) {
    let current = 0;
    let timer = 0;

    const show = (next: number) => {
      const prevItem = items[current];
      const nextItem = items[next];
      prevItem?.classList.remove("is-active");
      prevItem?.classList.add("is-leaving");
      window.setTimeout(() => prevItem?.classList.remove("is-leaving"), 480);
      nextItem?.classList.add("is-active");
      current = next;
    };

    const start = () => {
      window.clearInterval(timer);
      timer = window.setInterval(() => {
        show((current + 1) % items.length);
      }, 4500);
    };

    start();
    noticeBoard.addEventListener("mouseenter", () => window.clearInterval(timer));
    noticeBoard.addEventListener("mouseleave", start);
  }
}
