# Baton: reading the founder-to-professional transition in listed Indian firms

## Response to comments

[[TABLE:response]]

# 1 Problem statement

Most large Indian listed companies still have an identifiable promoter. Many of them are somewhere between a firm run by its founder and one run by a professional team under a board. The move is rarely clean. Founders step back and return, chief executives arrive and leave within two years, and boards find that formal authority and real authority sit in different rooms.

Our core question is how far a promoter-led organisation has moved from founder control to professional management, which design misfits threaten that move, and what design options are open. Boards and nomination committees ask it when they plan succession. Investors ask it during diligence. Advisors ask it when a family wants to step back without losing the firm.

These users rarely get inside the company, so Baton works only from public, dated documents. It says plainly when the evidence cannot support a verdict, and the same evidence always gives the same answer.

# 2 Integrated framework

The midterm drew on six frameworks. Several of them sat beside the scoring and never changed a number. We have cut the design to three constructs and one culture construct, and every score now traces to one of them.

Life-cycle stage (Daft) is the spine. A firm's stage sets the design it needs: a young firm can run on its founder, while a firm at the formalisation stage needs delegation, systems and a second line of managers. Stage moderates every hypothesis below.

Structure and control is measured on centralisation, professional depth and dependence. Centralisation (C) asks how much control sits with the promoter group. Professional depth (P) asks how deep the non-promoter management layer and the formal systems go. Promoter-entity dependence (D) brings resource dependence into the same construct, through related-party flows and pledged promoter shares. Pfeffer and Salancik's argument is that whoever controls critical resources shapes decisions, so we treat dependence as a form of control and stopped scoring it as a separate framework.

Change process uses Lewin's unfreeze, move and refreeze as the single change construct. Following the advice given to another group, Kotter is folded in: the guiding coalition and the anchoring of change appear in how succession is disclosed and how a handover is designed. It is scored on change friction (R), which counts executive exits, early gatekeeper exits and reversals, and on succession process (S), which rates how staged and visible the handover is.

Culture stays as one construct and one dimension, founder-centrality of voice (V). Schein argues that founders embed culture through what they attend to and who speaks for the firm. That is hard to see from outside, but parts of it can be counted: who talks on earnings calls, who signs the letter to shareholders, who is quoted in press releases, whether claims in the annual report are contradicted by later events, and whether a founder without office still intervenes in public. Each of these is a number or a category with a written rule.

The competing values framework no longer enters any score. We use it only in section 8, as a way of describing the trade-offs between design options.

[[FIGURE]]

Figure 1 shows how the parts connect. Constructs on the left feed eight hypotheses, and each hypothesis feeds one or more rules. Table 1 states the hypotheses.

[[TABLE:hypotheses]]

Each hypothesis is written so that it can be tested. H1, for example, says that once a firm reaches formalisation, a combination of high promoter centralisation and thin professional depth makes a delegation crisis likely. That becomes rule M1: stage at least 3, C at least 4 and P at most 2.5. Table 2 lists all nine rules with their conditions.

[[TABLE:rules]]

The pattern names and numbers are the ones in Table 3 of the midterm. Table 2b shows how each rule changed once the hypotheses and the new codebook were in place.

[[TABLE:crosswalk]]

# 3 Codebook

The detailed codebook is the answer to the second comment. It now has 21 indicators, down from 28. We dropped any indicator without a public source that two coders could read the same way, and any that did not feed a hypothesis.

Each indicator has an identifier, a construct and hypothesis link, the exact document and section to read, a unit and time window, an extraction rule that says which text or figure counts, a counting method, a written rule for each of the five levels, a missing-data rule, a tie-break rule and a worked example. Appendix A prints all of it. Table 3 gives the summary.

[[TABLE:indicators]]

For each indicator the codebook names how text becomes a number. Ratios cover things like the independent-director share of the board or the promoter share of earnings-call words. Counts cover exits within 24 months or reversals within 60 months. Presence and absence apply to a checklist, such as the six formalisation items in S6. Categories apply where the structure itself is the evidence, as with the chair and CEO arrangement in S3. The coder records the raw value and the engine maps it to a level using the bands in the codebook. Two coders who record 72 and 74 percent independent directors therefore land on the same level, and nobody has to judge what "high" means.

The codebook is stored once, as a YAML file in the repository. The engine reads that file, the appendix tables in this report are generated from it, and the demo site renders it. The report and the code cannot drift apart. Any change to the file changes a short fingerprint (the configuration hash) that is printed on every output.

# 4 From data to score

The chain runs from the source document to an extracted value, then to an indicator level, a dimension score and a rule status, and ends with the interpretation and options.

## 4.1 Indian disclosure sources

The second half of the first comment pointed us to data that Indian listed firms must publish. These are now the primary sources.

The Corporate Governance Report under LODR Regulation 27 and Schedule V gives board composition, the independent-director share, committee membership and chairs, meeting counts and the chair and managing director arrangement. It drives S1 to S4 and part of S5 and S6. From FY2024 it also lists senior management, which makes professional depth easier to measure.

The Business Responsibility and Sustainability Report gives headcount in Section A and names who is responsible for sustainability decisions in Section B. It feeds L2 and one item of S6. It exists only from FY2022, so older cases fall back on the annual report and the older Business Responsibility Report.

Regulation 30 disclosures cover appointments and cessations of directors, key managerial personnel and senior management, independent-director resignation letters with detailed reasons, auditor resignations and earnings-call transcripts. They drive T1, T2, T4, K1 and K4.

The quarterly shareholding pattern gives promoter holding and encumbered shares (S8). Related-party disclosures under Regulation 23 and the Ind AS 24 note give promoter-entity flows (S7).

Dated media coverage is used only where filings are silent, mainly for founder interventions outside office (K5), and it carries a lower weight.

## 4.2 Evidence weight and confidence

Each item of evidence has a type. Statutory facts weigh 1.0, named third parties 0.6, company narrative 0.4, anonymous-source media 0.3, aggregate employee themes 0.2 and the analyst's own inference zero. When sources disagree, the higher-ranked type wins; within a type, the most recent wins.

Confidence follows fixed rules. It is High with two independent source groups, at least one fact and no disagreement. It is Medium with one fact, or with two agreeing non-fact sources from different groups. Everything else is Low, and employee voice alone is always Low. A disagreement caps confidence at Medium. Evidence three to five years old drops one level, evidence older than five years is context only, and nothing published after the cutoff counts.

A dimension is the confidence-weighted mean of its indicators. It needs at least half of them scored, or it is reported as indeterminate.

## 4.3 Rule statuses

Rules use three-valued logic, so a condition can be true, false or unknown. A rule is Confirmed when every condition holds on strong inputs. It is Possible when the conditions hold but one rests on weak or contested evidence. It is Ruled out when a condition fails on strong evidence, and Unlikely when the failure rests only on weak evidence. When nothing fails but something is unknown, the rule cannot be assessed. This is how Baton meets requirement G of the brief. Weak evidence can never produce a negative verdict.

# 5 Architecture

Baton is a Python package with a command-line tool and a small analyst app. The source is public at github.com/Adarshdgr8/baton, with a live portal at adarshdgr8.github.io/baton.

The language model has one job, which is extraction. It reads a filing and proposes quotes with a page reference and a candidate indicator. Each proposed quote is then matched against the source text, and anything that does not appear there is dropped and logged. A coder accepts or rejects what is left and records the value. From that point the work is done by fixed rules, and the model never assigns a level, a score or a status.

The extraction model is Gemini, called through Google's public interface with a structured output format. The model name is read from the account at run time, so it is not fixed in code. The key is kept in a local file that is excluded from the repository. Tests and the public demo run on an offline extractor that needs no key. Token counts and cost are logged for every run.

The repository includes 76 automated tests. They cover every rule, the three-valued logic, confidence and recency, contests, eleven stress tests and golden files that lock every reported number. They run on each change. A static demo site shows the codebook and every report.

# 6 Validation

## 6.1 What the midterm pilot showed

The midterm reported shadow authority (M3) as Confirmed for Infosys at a cutoff of 30 November 2016. We wrote that rule knowing what happened in 2017, so the result was a consistency check and nothing more.

For this revision we rebuilt the Infosys evidence pack from sources we could verify line by line: the FY2016 Corporate Governance Report and Board's report, the October 2016 earnings-call transcripts and dated Business Standard coverage of the 2013 and 2014 leadership changes. On that evidence half of the indicators are scored. Centralisation is low, professional depth is high and the firm sits at the elaboration stage. The delegation-crisis and succession-cliff patterns are ruled out. Shadow authority cannot be assessed. The midterm version fired it on the founder's 2013 return as executive chairman, but under the revised codebook a reversal more than 36 months before the cutoff sits at level 2, below the rule's threshold, and the other route through the rule (founder interventions from outside office, K5) is not yet coded. The founders' public criticism of the board that we could find is dated 2017, after the cutoff. Section 7 works through this case.

The rebuilt result is weaker than the midterm claim, but every step in it can be checked against a filing. A pre-registered test on cases the coders have not seen will tell us more than any development case.

## 6.2 Pre-registered protocol

The codebook will be frozen as version 1.0 after the development cases are coded, and its hash recorded before any validation case is opened. The development set has three firms, Infosys, Marico and one more. Thresholds are tuned there only.

The validation set will have eight to twelve listed promoter- or founder-led firms with a documented outcome after a cutoff date, a mix of troubled and smooth handovers. One member sets each outcome label from cited sources. Coders work from evidence packs that stop before the cutoff and never see the label. A firm qualifies if it is listed, has an identifiable promoter group, is past the entrepreneurial stage and has dated filings before the cutoff. No case enters from memory.

We will report a confusion matrix of flagged patterns against outcomes, the share of patterns that could not be assessed, the stress-test results and one fully worked case. With about ten firms this is a pilot. We will not claim accuracy beyond what that number supports.

## 6.3 Reliability

Two members will code the same sample independently on the coding sheet that Baton generates. The tool reports agreement and Cohen's kappa for each indicator. Any indicator below 0.6 gets its rule rewritten and recoded before the freeze.

[[RESULTS]]

# 7 Worked case: Infosys at 30 November 2016

This case shows each step of the chain with the evidence itself.

[[TABLE:worked]]

The FY2016 governance report states that "the Board consists of nine members of which seven are independent directors". The coder records 7 of 9, or 0.78, for S2. The S2 bands put any share of 60 percent or more at level 1, the least centralised level. The same document names an independent chair and a non-promoter chief executive, giving level 1 for S3. With S1 and S4 also at level 1, centralisation scores 1.0 with Medium confidence, since three of its four indicators rest on a single filing. Rule M1 needs C at 4 or above, so the unresolved delegation crisis is ruled out on strong evidence.

The same case shows where Baton stops. Exits of executives and directors are scored only after a full search of the exchange archive for the 24 months before the cutoff, and that search is not finished. The FY2016 Board's report alone shows the chief financial officer leaving in October 2015 and two independent directors resigning in 2015, one of them for personal reasons. Until that search and a logged media search are complete, T2 and K5 stay unscored, and so the control-vacuum and shadow-authority patterns cannot be assessed. The report lists this as a blind spot and makes no guess.

# 8 Design options

Each pattern carries a short set of options, listed in the codebook. We describe their trade-offs through the competing values framework, since most of them move a firm along its axes. Delegating decisions through a written delegation of authority (for M1) moves the firm from the control quadrant towards the collaborate quadrant and costs some speed while the second line learns. Defining a founder's post-exit role in writing (for M3) trades some of the founder's flexibility for internal clarity. A succession process run by the nomination committee (for M7) adds formal process at the expense of the founder's discretion over timing. These are options for a board to weigh. Baton does not rank them.

# 9 Blind spots

Public data shows structure and events. It misses influence that never reaches a filing or the press, such as a founder who calls the chief executive every evening. Disclosure also improves over time. BRSR exists only from FY2022 and transcripts were mandatory only from 2022, so older cases have more gaps. Firms that disclose more can look worse on counts of exits and reversals, simply because they report them. Our thresholds come from theory and development cases and still need testing on unseen firms. Finally, officers are analysed only in their official roles, in line with the Digital Personal Data Protection Act 2023, and employee reviews are used only as aggregate themes.

# References

Cohen, J. (1960). A coefficient of agreement for nominal scales. Educational and Psychological Measurement, 20(1), 37-46.

Daft, R. L. (2020). Organization theory and design (13th ed.). Cengage Learning.

Greiner, L. E. (1972). Evolution and revolution as organizations grow. Harvard Business Review, 50(4), 37-46.

Kotter, J. P. (1995). Leading change: Why transformation efforts fail. Harvard Business Review, 73(2), 59-67.

Landis, J. R., & Koch, G. G. (1977). The measurement of observer agreement for categorical data. Biometrics, 33(1), 159-174.

Lewin, K. (1947). Frontiers in group dynamics. Human Relations, 1(1), 5-41.

Meyer, J. W., & Rowan, B. (1977). Institutionalized organizations: Formal structure as myth and ceremony. American Journal of Sociology, 83(2), 340-363.

Mintzberg, H. (1979). The structuring of organizations. Prentice-Hall.

Pfeffer, J., & Salancik, G. R. (1978). The external control of organizations: A resource dependence perspective. Harper & Row.

Quinn, R. E., & Rohrbaugh, J. (1983). A spatial model of effectiveness criteria. Management Science, 29(3), 363-377.

Schein, E. H. (1983). The role of the founder in creating organizational culture. Organizational Dynamics, 12(1), 13-28.

Securities and Exchange Board of India (2015, as amended). SEBI (Listing Obligations and Disclosure Requirements) Regulations, 2015.

Government of India (2023). The Digital Personal Data Protection Act, 2023.

Infosys Limited (2016). Annual Report 2015-16: Corporate governance report; Board's report.

Infosys Limited (2016). Q2 FY2017 earnings call transcripts, 14 October 2016 (Form 6-K exhibits 99.5 and 99.6).

Business Standard (3 June 2013). Infosys spurts after Narayana Murthy returns to board.

Business Standard (13 June 2014). Murthy ends second innings with a masterstroke.

# AI use log

[[TABLE:ailog]]

# Appendix A: Codebook v1.0

[[APPENDIX]]
