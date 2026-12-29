import { expect, it } from "vitest";
import { drivePlace, openInWords } from "./onedrive-place";

const OWN = "https://contoso-my.sharepoint.com/personal/jo_contoso_onmicrosoft_com/Documents/Walkthru/Level%201.pdf";
const SITE = "https://contoso.sharepoint.com/sites/Projects/Shared%20Documents/School/Level%201.pdf";

it("names a person's own OneDrive and a site the way they do", () => {
  expect(drivePlace(OWN, "Level 1.pdf")).toBe("OneDrive › Walkthru › Level 1.pdf");
  expect(drivePlace(SITE, "Level 1.pdf")).toBe("Projects › Shared Documents › School › Level 1.pdf");
  expect(drivePlace("https://contoso-my.sharepoint.com/my?id=%2Fpersonal%2Fjo%2FDocuments%2FLevel%201%2Epdf", "Level 1.pdf"))
    .toBe("OneDrive › Level 1.pdf");
  expect(drivePlace("https://1drv.ms/b/abc", "Level 1.pdf")).toBeNull();
  expect(drivePlace(null, "Level 1.pdf")).toBeNull();
});

it("says where a link opens", () => {
  expect(openInWords(OWN)).toBe("Open in OneDrive");
  expect(openInWords(SITE)).toBe("Open in SharePoint");
  expect(openInWords("https://1drv.ms/b/abc")).toBe("Open in OneDrive");
});
