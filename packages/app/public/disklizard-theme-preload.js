;(() => {
  let saved
  try {
    saved = localStorage.getItem("disklizard-color-scheme")
  } catch {}
  const dark =
    saved === "dark" ||
    (saved !== "light" && matchMedia("(prefers-color-scheme: dark)").matches)
  document.documentElement.style.colorScheme = dark ? "dark" : "light"
  document.documentElement.dataset.colorScheme = dark ? "dark" : "light"
  document.documentElement.classList.toggle("dark", dark)
})()
