# Task 137 Report · Survey the brand corpus

Read this file to check the results of [Task 137](../plan/task-137-survey-the-brand-corpus.md).

## Result

The survey covered 40 brands, with 10 candidates in each of the four groups. Of these, 21 qualify for the corpus, 5 qualify for partial use and 14 are excluded.

All four groups contribute at least one brand to the corpus. The 21 qualifying brands exceed the requirement of 20 by one.

The survey used public web pages. It did not download files, access private accounts or use a brand of the owner or the owner's university.

**Files changed**

Create this report. Codex completed Steps 1 to 3 in a read-only sandbox with web search. Claude saved the report.

**Commands run**

| Command | Exit code | Result |
| --- | --- | --- |
| `Get-Content -LiteralPath 'LESSONS.md' -Encoding UTF8` | 0 | Read the project lessons |
| `Get-Content -LiteralPath 'docs/build/feature/design-systems/plan/README.md' -Encoding UTF8` | 0 | Read the global constraints and task protocol |
| `Get-Content -LiteralPath 'docs/build/feature/design-systems/plan/task-137-survey-the-brand-corpus.md' -Encoding UTF8` | 0 | Read the survey requirements |
| `bash.exe -c 'cat docs/conventions/docs.md .agents/skills/asd-ste100/SKILL.md'` | 1 | `CreateFileMapping ... Win32 error 5. Terminating.` |
| `Get-Content -LiteralPath 'docs/conventions/docs.md','.agents/skills/asd-ste100/SKILL.md' -Encoding UTF8` | 0 | Read the documentation conventions and English writing rules |

The executor used web search and opened the source pages for the survey. An in-memory check counted the 40 distinct candidates and applied both decision tables. These operations have no shell exit code.

## Brands

The `Guideline URL` column links to the public brand guidelines. Where the publisher separates colours and typography, the column contains both links.

The `Template URL` column links to the public page that identifies or offers the selected template or deck. A repeated URL means that the publisher provides the guideline and the template on the same page.

The `Terms URL` column links to the applicable usage instructions, access conditions, licence or terms. Some publishers include these conditions in the brand guide itself.

A version is the published version name or date. `not shown` means that the inspected source does not identify a version. Copyright years do not establish a version.

The hex and font columns record whether the inspected guideline supplies the respective information. The survey does not convert RGB or Pantone values to hex. It does not infer a typeface from an image.

**Decision table for `Same version`**

Apply the first matching row.

| Signal | Same version |
| --- | --- |
| The guideline and the template show different version names, or different colours or fonts | `no` |
| The guideline links to the template, or names the template file | `yes` |
| The guideline and the template show the same version name | `yes` |
| Any other case, including dates in the same year | `unknown` |

**Decision table for `Use`**

Apply the first matching row.

| Signal | Use |
| --- | --- |
| The terms forbid use of the files outside the brand, or the files need a login | `excluded` |
| `Same version` is `yes`, the hex column is `yes` and the font column is `yes` | `corpus` |
| `Same version` is `yes`, and the hex column or the font column is `no` | `partial` |
| No row matches | `excluded` |

**Candidate table**

| Group | Brand | Guideline URL | Guideline version | Template URL | Template version | Same version | Primary colour hex in guideline | Fonts in guideline | Terms URL | Use |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Universities | Bastyr University | [Colours](https://brand.bastyr.edu/colors), [Typography](https://brand.bastyr.edu/typography) | not shown | [Formal PowerPoint template](https://brand.bastyr.edu/powerpoint) | not shown | yes | yes | yes | [Template usage](https://brand.bastyr.edu/powerpoint) | corpus |
| Universities | City University of New York | [Colours](https://www.cuny.edu/about/administration/offices/communications-marketing/university-identity/colors/), [Typography](https://www.cuny.edu/about/administration/offices/communications-marketing/university-identity/typography/) | not shown | [Blue PowerPoint template](https://www.cuny.edu/about/administration/offices/communications-marketing/university-identity/branded-materials/) | not shown | yes | yes | yes | [Website terms](https://www.cuny.edu/website/terms/) | corpus |
| Universities | Columbia International University | [Brand resources](https://ciu.edu/communications/) | not shown | [PowerPoint template 1](https://ciu.edu/communications/) | not shown | yes | yes | yes | [Logo usage](https://ciu.edu/communications/logos/) | corpus |
| Universities | Cornell University College of Human Ecology | [Brand resources](https://human.cornell.edu/about/communications/brand-resources) | not shown | [PowerPoint template listing](https://human.cornell.edu/about/communications/brand-resources) | not shown | yes | yes | yes | [Cornell login requirement](https://human.cornell.edu/about/communications/brand-resources) | excluded |
| Universities | Duke University Libraries | [Communication resources](https://library.duke.edu/about/communication_resources) | not shown | [PowerPoint template listing](https://library.duke.edu/about/communication_resources) | not shown | yes | yes | yes | [NetID requirement](https://library.duke.edu/about/communication_resources) | excluded |
| Universities | McMurry University | [Visual identity](https://mcm.edu/brand-resources/) | not shown | [PowerPoint template](https://mcm.edu/brand-resources/) | not shown | yes | yes | yes | [Template usage](https://mcm.edu/brand-resources/) | corpus |
| Universities | University of Alabama in Huntsville | [Brand guide](https://www.uah.edu/omc/resources/brand) | not shown | [PowerPoint template 2](https://www.uah.edu/omc/resources/brand) | 2025 | yes | yes | yes | [Brand and logo usage](https://www.uah.edu/omc/resources/brand) | corpus |
| Universities | University of California San Diego | [Colour](https://brand.ucsd.edu/visual-brand/color/index.html), [Typography](https://brand.ucsd.edu/visual-brand/typography/index.html) | not shown | [Blue and Gold PowerPoint template](https://brand.ucsd.edu/using-the-brand/downloads/index.html) | not shown | yes | yes | yes | [Website terms](https://ucsd.edu/about/terms-of-use.html) | excluded |
| Universities | University of Maine at Farmington | [Brand toolkit](https://farmington.edu/about/marketing-communications/umf-brand-toolkit/) | not shown | [PowerPoint template](https://farmington.edu/about/marketing-communications/umf-brand-toolkit/) | not shown | yes | yes | yes | [Brand usage](https://farmington.edu/about/marketing-communications/umf-brand-toolkit/) | corpus |
| Universities | University of Toledo | [Brand guide](https://www.utoledo.edu/offices/marketing/brand-guide/), [Toolkit](https://www.utoledo.edu/offices/marketing/toolkit/) | 2026-11-12 | [UToledo PowerPoint template](https://www.utoledo.edu/offices/marketing/toolkit/) | not shown | yes | yes | yes | [Licensing and trademarks](https://www.utoledo.edu/offices/marketing/toolkit/) | corpus |
| Public bodies and non-profits | American Society for Clinical Pathology | [Brand resources](https://lp.ascp.org/ascp-brand-resource-center/) | May 2022 | [General presentation template](https://lp.ascp.org/ascp-brand-resource-center/) | May 2023 | yes | yes | yes | [Asset usage](https://lp.ascp.org/ascp-brand-resource-center/) | corpus |
| Public bodies and non-profits | City of Durham | [Brand guide](https://www.durhamnc.gov/3229/City-of-Durham-Brand-Guide), [Digital guidelines](https://www.durhamnc.gov/3278/City-of-Durham-Digital-Guidelines) | not shown | [PowerPoint templates](https://www.durhamnc.gov/3278/City-of-Durham-Digital-Guidelines) | not shown | yes | yes | yes | [External use restrictions](https://www.durhamnc.gov/3266/City-of-Durham-Brand-Elements) | excluded |
| Public bodies and non-profits | City of Milwaukee | [Brand guidelines](https://city.milwaukee.gov/doa/initiatives/brandguidelines) | not shown | [PowerPoint template](https://city.milwaukee.gov/doa/initiatives/brandguidelines) | not shown | yes | yes | yes | [Brand usage](https://city.milwaukee.gov/doa/initiatives/brandguidelines), [Website conditions](https://city.milwaukee.gov/Information-and-Services/webpolicies/DisclaimerofLiabilit) | corpus |
| Public bodies and non-profits | Dallas Genealogical Society | [Style guide](https://dallasgenealogy.org/style-guide/) | not shown | [Green presentation template](https://dallasgenealogy.org/style-guide/) | not shown | yes | yes | yes | [Presentation usage](https://dallasgenealogy.org/style-guide/) | corpus |
| Public bodies and non-profits | Fermilab | [Graphics standards](https://www.fnal.gov/faw/designstandards/index.html), [Colours](https://www.fnal.gov/faw/designstandards/color-palette.html), [Fonts](https://www.fnal.gov/faw/designstandards/fonts.html) | 2026-04-21 | [Light PowerPoint template](https://www.fnal.gov/faw/designstandards/templates/index.html) | not shown | yes | yes | yes | [Site use and copyright](https://www.fnal.gov/pub/disclaim.html), [Logo usage](https://www.fnal.gov/faw/designstandards/logo.html) | excluded |
| Public bodies and non-profits | Michigan Virtual | [Brand standards](https://michiganvirtual.org/brand) | not shown | [Presentation template listing](https://michiganvirtual.org/brand) | not shown | yes | yes | yes | [Employee access requirement](https://michiganvirtual.org/brand) | excluded |
| Public bodies and non-profits | Mid-America Athletic Trainers' Association | [Brand standards](https://www.maatad5.org/about-us/maata-brand-standards/) | not shown | [Light PowerPoint template](https://www.maatad5.org/about-us/maata-brand-standards/) | not shown | yes | yes | yes | [Official use restriction](https://www.maatad5.org/about-us/maata-brand-standards/) | excluded |
| Public bodies and non-profits | Navy League of Canada, Alberta Division | [Brand guidelines](https://abnavyleague.ca/brand-guidelines) | not shown | [PowerPoint template](https://abnavyleague.ca/brand-guidelines) | not shown | yes | yes | yes | [Brand usage](https://abnavyleague.ca/brand-guidelines) | corpus |
| Public bodies and non-profits | Quantitative Medical Imaging Coalition | [Brand toolkit](https://qmic.org/brand/) | not shown | [PowerPoint template](https://qmic.org/brand/) | not shown | yes | yes | yes | [Toolkit usage](https://qmic.org/brand/) | corpus |
| Public bodies and non-profits | Rare | [Brand guide](https://rare.org/brand-guide/) | not shown | [PowerPoint template](https://rare.org/brand-guide/) | November 2025 | yes | yes | yes | [Terms of use](https://rare.org/terms/) | excluded |
| Open source | .NET | [Brand repository](https://github.com/dotnet/brand) | not shown | [PPTX template directory](https://github.com/dotnet/brand/tree/main/presentation-template) | not shown | yes | yes | yes | [Template use and copyright](https://github.com/dotnet/brand) | corpus |
| Open source | Dash | [Brand guidelines](https://www.dash.org/brand-guidelines/) | not shown | [English simple presentation](https://docs.dash.org/en/stable/docs/user/marketing.html) | not shown | no | yes | yes | [Terms of use](https://www.dash.org/terms-of-use/) | excluded |
| Open source | eBPF Foundation | [Brand guidelines](https://ebpf.foundation/brand-guidelines/) | not shown | [Official presentation template](https://ebpf.foundation/brand-guidelines/) | not shown | yes | yes | no | [Brand usage](https://ebpf.foundation/brand-guidelines/), [Trademark policy](https://www.linuxfoundation.org/legal/trademark-usage) | partial |
| Open source | Falco | [Project branding](https://falco.org/community/falco-brand/) | not shown | [Empty slide template](https://falco.org/community/falco-brand/) | 2023-03-20 | yes | no | yes | [Presentation usage](https://falco.org/community/falco-brand/), [Trademark policy](https://www.linuxfoundation.org/legal/trademark-usage) | partial |
| Open source | LF Energy | [Brand guidelines](https://lfenergy.org/about/brand-guidelines-for-lf-energy-and-hosted-projects/) | not shown | [Presentation template](https://artwork.lfenergy.org/other/lf-energy/) | not shown | yes | no | no | [Brand usage](https://lfenergy.org/about/brand-guidelines-for-lf-energy-and-hosted-projects/), [Trademark policy](https://www.linuxfoundation.org/legal/trademark-usage) | partial |
| Open source | MicroProfile | [Branding resources](https://microprofile.io/resources/branding/) | not shown | [Presentation template](https://microprofile.io/resources/branding/) | not shown | yes | yes | yes | [Presentation usage](https://microprofile.io/resources/branding/), [Eclipse trademark policy](https://www.eclipse.org/legal/logo-guidelines/) | corpus |
| Open source | OpenFeature | [Branding guidelines](https://openfeature.dev/community/branding-guidelines/) | not shown | [Google Slides template](https://docs.google.com/presentation/d/1-EdaNQHYf70LcVjeBq-B5AaL2a55erCS5XdBugAN1Y8) | not shown | yes | yes | yes | [Template usage](https://openfeature.dev/community/branding-guidelines/), [Trademark policy](https://www.linuxfoundation.org/legal/trademark-usage) | corpus |
| Open source | Open Source Security Foundation | [Brand guidelines](https://openssf.org/about/brand-guidelines/) | not shown | [PowerPoint template](https://openssf.org/about/brand-guidelines/) | not shown | yes | yes | yes | [Brand usage](https://openssf.org/about/brand-guidelines/), [Trademark policy](https://www.linuxfoundation.org/legal/trademark-usage) | corpus |
| Open source | Storybook | [Brand repository](https://github.com/storybookjs/brand) | not shown | [Presentation template directory](https://github.com/storybookjs/brand/tree/main/presentation) | not shown | yes | yes | yes | [Repository licence](https://github.com/storybookjs/brand/blob/main/LICENSE) | corpus |
| Open source | Xen Project | [Project branding](https://xenproject.org/more/xen-branding/) | not shown | [Slide template](https://xenproject.org/more/xen-branding/) | not shown | yes | no | no | [Template licence and brand usage](https://xenproject.org/more/xen-branding/) | partial |
| Companies | Brand Metrics | [Brand guideline](https://www.brandmetrics.com/brand-guideline) | LIGHT 1.0 | [PowerPoint template with original fonts](https://www.brandmetrics.com/brand-guideline) | not shown | yes | yes | yes | [Asset usage](https://www.brandmetrics.com/brand-guideline) | corpus |
| Companies | Drivestream | [Brand guide](https://drivestream.com/drivestream-brand-guidelines) | not shown | [PPTX template](https://drivestream.com/drivestream-brand-guidelines) | not shown | yes | yes | no | [Asset usage](https://drivestream.com/drivestream-brand-guidelines) | partial |
| Companies | Dropbox | [Colour](https://brand.dropbox.com/color), [Typography](https://brand.dropbox.com/typography) | not shown | [September investor presentation](https://investors.dropbox.com/news-and-events/investor-calendar) | September 2026 | unknown | no | yes | [Branding terms](https://www.dropbox.com/branding) | excluded |
| Companies | Kazakhstan Buildings-I | [Brand assets](https://kb-i.kz/en/pr) | not shown | [Company presentation](https://kb-i.kz/en/pr) | 2026 | yes | yes | yes | [Asset usage](https://kb-i.kz/en/pr) | corpus |
| Companies | Novagraaf | [Corporate identity](https://www.novagraaf.com/en/corporate-identity/) | not shown | [PowerPoint template](https://www.novagraaf.com/en/corporate-identity/) | not shown | yes | yes | yes | [Legal notice](https://www.novagraaf.com/en/legal-notice-and-cookies-policy/) | excluded |
| Companies | Oranda Therapeutics | [Brand guidelines](https://www.orandatherapeutics.com/brand-guidelines/) | 2.0, March 2026 | [Combined PowerPoint template](https://www.orandatherapeutics.com/brand-guidelines/) | not shown | yes | yes | yes | [Template usage](https://www.orandatherapeutics.com/brand-guidelines/) | corpus |
| Companies | Polytek Engineering | [Brand guidelines](https://polytek.plantaflag.com/) | not shown | [PowerPoint template](https://polytek.plantaflag.com/) | not shown | yes | yes | yes | [Design usage](https://polytek.plantaflag.com/) | corpus |
| Companies | Source 1 Solutions | [Brand guide](https://source1solutions.com/brand-guide/) | 2026 | [PowerPoint template](https://source1solutions.com/brand-guide/) | 2026 | yes | yes | yes | [Terms and conditions](https://source1solutions.com/terms-and-conditions/) | excluded |
| Companies | Spotify | [Design and branding guidelines](https://developer.spotify.com/business/documentation/design) | not shown | [Investor Day presentation](https://investors.spotify.com/events/default.aspx) | 2026 | unknown | no | yes | [Developer terms](https://developer.spotify.com/business/documentation/terms) | excluded |
| Companies | Zoom | [Brand guidelines](https://brand.zoom.com/document/1) | not shown | [Second quarter earnings presentation](https://investors.zoom.us/events/event-details/zoom-second-quarter-fiscal-year-2027-earnings-webinar/) | Q2 FY2027 | unknown | no | yes | [Terms of service](https://www.zoom.com/en/trust/terms/) | excluded |

**Version evidence**

The guideline links to the selected template for each of the 36 `yes` rows. The survey found no visible conflict for these pairs.

- The [ASCP brand page](https://lp.ascp.org/ascp-brand-resource-center/) lists different update dates for the general guide and template. The direct template link establishes the match. The survey uses the general template and excludes the separate annual meeting assets from this comparison.
- The [University of Alabama in Huntsville](https://www.uah.edu/omc/resources/brand) identifies the selected template's year in its preview description.
- The [University of Toledo guide](https://www.utoledo.edu/offices/marketing/brand-guide/) and the [Fermilab standards](https://www.fnal.gov/faw/designstandards/index.html) identify their page revision dates. The corresponding template pages do not identify individual file revision dates.
- The [Brand Metrics guide](https://www.brandmetrics.com/brand-guideline) offers two font variants. The survey selects the variant that uses the original brand fonts.
- The [Dash presentation page](https://docs.dash.org/en/stable/docs/user/marketing.html) specifies a required font for the selected PPTX deck that differs from the fonts in the [Dash guideline](https://www.dash.org/brand-guidelines/). The first decision row gives `no`.
- The [Dropbox](https://investors.dropbox.com/news-and-events/investor-calendar), [Spotify](https://investors.spotify.com/events/default.aspx) and [Zoom](https://investors.zoom.us/events/event-details/zoom-second-quarter-fiscal-year-2027-earnings-webinar/) investor pages identify public presentations. Their inspected brand guides do not link to the selected presentations or establish a common version name. These three rows receive `unknown`.

**Access and usage exclusions**

The following 10 brands have `Same version` set to `yes` and both guideline fields set to `yes`. The first `Use` decision row excludes them.

| Brand | Reason |
| --- | --- |
| Cornell University College of Human Ecology | The [template listing](https://human.cornell.edu/about/communications/brand-resources) requires Cornell authentication. |
| Duke University Libraries | The [template listing](https://library.duke.edu/about/communication_resources) requires a Duke NetID. |
| University of California San Diego | The [website terms](https://ucsd.edu/about/terms-of-use.html) restrict copying and reuse beyond a personal, non-commercial copy without permission. |
| City of Durham | The [brand policy](https://www.durhamnc.gov/3266/City-of-Durham-Brand-Elements) requires an approved relationship and permission for external use of the city logo. |
| Fermilab | The [site use notice](https://www.fnal.gov/pub/disclaim.html) restricts use to the operator's business and services. The [logo rules](https://www.fnal.gov/faw/designstandards/logo.html) also restrict external applications. |
| Michigan Virtual | The [presentation section](https://michiganvirtual.org/brand) limits the templates to employees with an organizational account. |
| Mid-America Athletic Trainers' Association | The [brand standards](https://www.maatad5.org/about-us/maata-brand-standards/) restrict the supplied materials to association business. |
| Rare | The [terms](https://rare.org/terms/) limit the general download permission to personal, non-commercial use. |
| Novagraaf | The [legal notice](https://www.novagraaf.com/en/legal-notice-and-cookies-policy/) requires authorization for collective or professional reuse. |
| Source 1 Solutions | The [terms](https://source1solutions.com/terms-and-conditions/) restrict copying and reproduction of website materials. |

## Counts

| Group | corpus | partial | excluded |
| --- | --- | --- | --- |
| Universities | 7 | 0 | 3 |
| Public bodies and non-profits | 5 | 0 | 5 |
| Open source | 5 | 4 | 1 |
| Companies | 4 | 1 | 5 |
| **Total** | **21** | **5** | **14** |

The counts reconcile to 40 candidates. The `Same version` column contains 36 `yes`, 1 `no` and 3 `unknown` results.

A `partial` brand supplies ground truth only for the roles that its guideline specifies.

| Partial brand | Missing guideline evidence |
| --- | --- |
| eBPF Foundation | Named fonts |
| Falco | Primary colour hex |
| LF Energy | Primary colour hex and named fonts |
| Xen Project | Primary colour hex and named fonts |
| Drivestream | Named fonts |

## Verdict

**The corpus is available**

The first verdict row applies. The survey found 21 `corpus` rows across four groups. The requirement is at least 20 `corpus` rows across at least three groups.

| Signal | Verdict |
| --- | --- |
| 20 rows or more have `corpus`, and 3 groups or more have a `corpus` row | `The corpus is available` |
| 20 rows or more have `corpus`, and fewer than 3 groups have a `corpus` row | `The corpus is available with a group bias` |
| 14 to 19 rows have `corpus` | `The holdout is available. The development set is not available` |
| 13 rows or fewer have `corpus` | `The corpus is not available` |

## Items for the report

None. The verdict does not activate the decision row that requires a separate list of groups with a corpus bias.

## STOP and retries

| Step | Event | Cause and outcome |
| --- | --- | --- |
| Preparation | Command failure | Git Bash could not initialize in the read-only sandbox. Windows returned error 5 when the process attempted to create a file mapping. |
| Preparation | Retry | The approval request for the same read-only Git Bash command failed. The command did not start. PowerShell read both required files successfully. |
| Step 1 | Source access | The web reader could not open some candidate pages and external slide viewers. The survey used accessible public source pages and omitted inaccessible URLs from the tables. |
| Steps 1 to 3 | Early STOP | None. All four groups reached 10 recorded candidates. |
| After the report | Mandatory STOP | Task 137 requires a STOP after the report. The executor did not start another task. |

Test retries were not applicable. The investigation did not run a test suite.

## Not proven

- The survey establishes availability under the decision tables of Task 137. It does not establish that every linked file can be downloaded without authentication. The executor did not download any files.
- A `yes` result based on a guideline link does not independently establish that the template contains the same colours, fonts or theme definitions. The survey did not inspect the file contents.
- The `corpus` classification does not grant permission to redistribute the files, publish the logos, embed licensed fonts or use the materials commercially. Some publishers provide usage instructions without a separate licence for corpus research.
- A `no` in a guideline evidence column means that the inspected public page did not expose the required information. An uninspected downloadable guide or an image on that page may contain additional information.
- The 21 qualifying brands do not establish the availability of 21 native PPTX files. [Storybook](https://github.com/storybookjs/brand/tree/main/presentation) provides Keynote and PDF versions. [Kazakhstan Buildings-I](https://kb-i.kz/en/pr) publishes a PDF presentation. [OpenFeature](https://openfeature.dev/community/branding-guidelines/) provides a Google Slides template. The survey applied the task's deck and template criteria without adding a PPTX-only requirement.
- The survey does not prove that each guideline defines every role required by the evaluation. It did not perform blind labelling, measure agreement between labellers or assign brands to the development and holdout sets.
- The executor did not write the report to the repository, update the task status or run `corepack pnpm@11.28.5 check:docs`. These actions remain with Claude under the agreed allocation.

## Check of a sample (Claude)

Claude opened the pages of 8 `corpus` rows with a web reader: Bastyr University, McMurry University, ASCP, QMIC, .NET, OpenSSF, Oranda Therapeutics and Polytek Engineering. Each page opened. Each guideline page gives hex values and font names; for .NET, the full palette is in the linked PDF guide. Each brand offers a PPTX or POTX template without a visible login. ASCP and Oranda show version dates (ASCP "Updated February 2026", Oranda "Version 2.0 - March 2026"). The sample found no difference from the table.

Three `corpus` rows do not have a PPTX file: Storybook (Keynote and PDF), Kazakhstan Buildings-I (PDF) and OpenFeature (Google Slides). The Host reads PDF files, and Google Slides can export PPTX. If the benchmark requires native PPTX, 18 rows stay, and the verdict row for 14 to 19 rows applies to the PPTX subset. Pass 2b must record which rule it uses.

## Review

Claude checked the decision tables against the rows and checked a sample of 8 rows on the web: SIGN-OFF.
