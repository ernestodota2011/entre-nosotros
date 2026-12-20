const header = document.getElementById("site-header");
const nav = document.getElementById("nav");
const navToggle = document.getElementById("nav-toggle");

if (nav && navToggle) {
  const closeNav = () => {
    nav.classList.remove("open");
    navToggle.setAttribute("aria-expanded", "false");
    navToggle.setAttribute("aria-label", "Abrir menú");
  };
  navToggle.addEventListener("click", () => {
    const open = nav.classList.toggle("open");
    navToggle.setAttribute("aria-expanded", String(open));
    navToggle.setAttribute("aria-label", open ? "Cerrar menú" : "Abrir menú");
  });
  nav.querySelectorAll("a").forEach((link) => link.addEventListener("click", closeNav));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeNav();
  });
}

const onScroll = () => {
  if (header) header.classList.toggle("scrolled", window.scrollY > 8);
};
onScroll();
window.addEventListener("scroll", onScroll, { passive: true });

const year = document.getElementById("year");
if (year) year.textContent = String(new Date().getFullYear());

const reveals = document.querySelectorAll(".reveal");
if ("IntersectionObserver" in window && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add("visible");
          observer.unobserve(entry.target);
        }
      }
    },
    { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
  );
  reveals.forEach((element) => observer.observe(element));
} else {
  reveals.forEach((element) => element.classList.add("visible"));
}

const REPO = "ernestodota2011/entre-nosotros";

async function loadLatestRelease() {
  const versionLabel = document.querySelector("[data-release-version]");
  try {
    const response = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { Accept: "application/vnd.github+json" },
    });
    if (!response.ok) return;
    const release = await response.json();
    if (versionLabel && release.tag_name) versionLabel.textContent = release.tag_name;
    const assets = Array.isArray(release.assets) ? release.assets : [];
    for (const link of document.querySelectorAll("[data-asset]")) {
      const suffix = link.getAttribute("data-asset");
      const asset = assets.find((item) => typeof item.name === "string" && item.name.endsWith(suffix));
      if (asset && asset.browser_download_url) {
        link.href = asset.browser_download_url;
        link.setAttribute("download", asset.name);
      }
    }
  } catch {
    // La página sigue enlazando a la lista de releases.
  }
}

void loadLatestRelease();
