# Task 137: Survey the brand corpus

Read this file to find 20 brands with a public guideline and a deck of the same version.

**Type:** Investigation

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `docs/conventions/docs.md` (sources)

**Files:**
- Create only the report under the Task protocol.

**Interfaces:**
- Uses: public web pages.
- Produces: the tables `Brands` and `Counts` and the verdict in the report. The second pass of Revision 15 uses them.

**STOP when:** Task protocol only. This task always ends with STOP after the report.

**Forbidden:** Save a downloaded file in the repository. Accept a source without a URL. Use a brand of the owner or of the university of the owner. Use a page that needs a login. Copy text or images of a guideline into the report.

- [x] **Step 1: Search the candidates**

Search the 4 groups. Record 8 candidates or more from each group before you stop the search:

1. Universities that publish a brand guide and an official PowerPoint template.
2. Public bodies and non-profit organizations that publish a brand guide and a template.
3. Open-source foundations and projects with a brand page.
4. Companies with a public brand portal and a public deck or template.

You can download a guideline or a template to a folder from `mktemp -d` in `Temp`, to read the version, the colours and the fonts. Delete the folder at the end of the task.

- [x] **Step 2: Record each candidate**

Write the table `Brands` with the columns `Group | Brand | Guideline URL | Guideline version | Template URL | Template version | Same version | Primary colour hex in guideline | Fonts in guideline | Terms URL | Use`. A version is a version name, a date or `not shown`. The hex and font columns contain `yes` or `no`, not the values.

Use this table for `Same version`. Use the first row that matches.

| Signal | Same version |
| --- | --- |
| The guideline and the template show different version names, or different colours or fonts | `no` |
| The guideline links to the template, or names the template file | `yes` |
| The guideline and the template show the same version name | `yes` |
| Any other case, including dates in the same year | `unknown` |

Use this table for `Use`. Use the first row that matches.

| Signal | Use |
| --- | --- |
| The terms forbid use of the files outside the brand, or the files need a login | `excluded` |
| `Same version` is `yes`, the hex column is `yes` and the font column is `yes` | `corpus` |
| `Same version` is `yes`, and the hex column or the font column is `no` | `partial` |
| No row matches | `excluded` |

- [x] **Step 3: Write the counts and the verdict**

Write the table `Counts` with the columns `Group | corpus | partial | excluded`. A `partial` brand is not ground truth for a role that its guideline does not give.

| Signal | Verdict |
| --- | --- |
| 20 rows or more have `corpus`, and 3 groups or more have a `corpus` row | `The corpus is available` |
| 20 rows or more have `corpus`, and fewer than 3 groups have a `corpus` row | `The corpus is available with a group bias`. Add the groups to the report |
| 14 to 19 rows have `corpus` | `The holdout is available. The development set is not available` |
| 13 rows or fewer have `corpus` | `The corpus is not available` |

- [x] **Step 4: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol. Include the tables `Brands` and `Counts`, and the verdict.
