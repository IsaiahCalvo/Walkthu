// What differs between the suite's desktop shells. Everything else in this
// folder is the same text in Walkthru and Plot.
module.exports = {
  name: "Walkthru",
  origin: "https://walkthru.kalvoe.com",
  releases: "https://github.com/IsaiahCalvo/Walkthu/releases/latest",
  // Pages of the phone apps, and a lab only the dev server shows.
  notKept: [/^mobile-plan-/, /^assets\/mobilePlan/, /^embedpdf\//, /^get-app\./, /^auth\.md$/],
};
