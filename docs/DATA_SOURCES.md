# Data Sources & Integrity Methodology

CUET Compass follows strict anti-fabrication rules:

1. **Reliable Sources Only:**
   - National Testing Agency CUET-UG Portal (`https://cuet.nta.nic.in/`)
   - University Grants Commission (`https://www.ugc.gov.in/`)
   - AISHE Institution Directory (`https://dashboard.aishe.gov.in/hedirectory`) & Open Government Data (`https://data.gov.in/`)
   - AICTE (`https://www.aicte-india.org/`)
   - Official University & Admission Portals (DU CSAS `ugadmission.uod.ac.in`, BHU `bhucuet.samarth.edu.in`, University of Allahabad `allduniv.ac.in` / `alldunivcuet.samarth.edu.in`, University of Lucknow `lkouniv.ac.in`, JNU `jnuee.jnu.ac.in`, Samarth eGov portals, and official Deemed/Private university websites).

2. **Official vs. Estimated vs. Not Available:**
   - **Official Data:** Directly published institutional portals, application fees, admission rules, and verified program catalogs.
   - **Estimated / Reference:** Indicative annual fee ranges published by universities/prospectuses or historical reference cutoff benchmarks clearly labeled as estimates.
   - **Not Available:** Displayed whenever verified semester-wise fee sheets or official numeric round cutoffs are not published centrally.

3. **Expected Cutoff Rule:**
   - Computed **only** when a college program has `>= 2` distinct years of historical numeric cutoff data, using a damped year-over-year shift (`max ±15 marks`), and always labeled `Estimated`.

4. **Verification Tracking:**
   - Every college, fee structure, cutoff, and source record stores `source_url` and `last_verified_at`.
