window.INSURANCE_DEMO = {
  "checklist": {
    "version": "demo-1.0",
    "scope": "Fictional internal policy-issuance QA checklist. No legal or regulatory determination.",
    "rules": [
      {
        "id": "QA-01",
        "title": "Policyholder and asset consistency",
        "fields": [
          "customer_id",
          "asset_id"
        ],
        "operation": "equal",
        "instruction": "Policyholder and asset identifiers must match the accepted quote."
      },
      {
        "id": "QA-02",
        "title": "Coverage period",
        "fields": [
          "start_date",
          "end_date"
        ],
        "operation": "period",
        "instruction": "The quoted and issued dates must match, and each period must end after it starts."
      },
      {
        "id": "QA-03",
        "title": "Coverage limit",
        "fields": [
          "coverage_limit_aed"
        ],
        "operation": "at_least",
        "instruction": "The issued coverage limit must be at least the accepted quote limit."
      },
      {
        "id": "QA-04",
        "title": "Deductible",
        "fields": [
          "deductible_aed"
        ],
        "operation": "at_most",
        "instruction": "The issued deductible cannot exceed the accepted quote deductible."
      },
      {
        "id": "QA-05",
        "title": "Premium reconciliation",
        "fields": [
          "premium_aed"
        ],
        "operation": "equal_money",
        "instruction": "The total issued premium (AED) must match the accepted quote."
      },
      {
        "id": "QA-06",
        "title": "Exclusions acknowledgement",
        "fields": [
          "exclusions_acknowledged"
        ],
        "operation": "confirmed",
        "instruction": "The case pack must contain evidence of the customer's exclusions acknowledgement."
      },
      {
        "id": "QA-07",
        "title": "Identity evidence",
        "fields": [
          "identity_verified"
        ],
        "operation": "confirmed",
        "instruction": "The case pack must contain the fictional internal identity verification record."
      },
      {
        "id": "QA-08",
        "title": "Cancellation disclosure",
        "fields": [
          "cancellation_disclosed"
        ],
        "operation": "confirmed",
        "instruction": "The issued policy must record the cancellation disclosure."
      }
    ]
  },
  "cases": [
    {
      "id": "CASE-001",
      "title": "Complete policy pack",
      "description": "All eight checks pass, but a human still decides whether to complete the review.",
      "quote": "customer_id: DEMO-C100\nasset_id: DEMO-VEH100\nstart_date: 2027-01-01\nend_date: 2028-01-01\ncoverage_limit_aed: 70000\ndeductible_aed: 500\npremium_aed: 1250",
      "policy": "customer_id: DEMO-C100\nasset_id: DEMO-VEH100\nstart_date: 2027-01-01\nend_date: 2028-01-01\ncoverage_limit_aed: 70000\ndeductible_aed: 500\npremium_aed: 1250\ncancellation_disclosed: yes",
      "evidence": "exclusions_acknowledged: yes\nidentity_verified: yes"
    },
    {
      "id": "CASE-002",
      "title": "Quote and policy mismatch",
      "description": "Coverage, deductible and premium differ from the accepted quote.",
      "quote": "customer_id: DEMO-C200\nasset_id: DEMO-VEH200\nstart_date: 2027-02-01\nend_date: 2028-02-01\ncoverage_limit_aed: 90000\ndeductible_aed: 750\npremium_aed: 1800",
      "policy": "customer_id: DEMO-C200\nasset_id: DEMO-VEH200\nstart_date: 2027-02-01\nend_date: 2028-02-01\ncoverage_limit_aed: 80000\ndeductible_aed: 1000\npremium_aed: 1900\ncancellation_disclosed: yes",
      "evidence": "exclusions_acknowledged: yes\nidentity_verified: yes"
    },
    {
      "id": "CASE-003",
      "title": "Incomplete file",
      "description": "The issued premium and identity evidence are missing, and cancellation disclosure is unconfirmed.",
      "quote": "customer_id: DEMO-C300\nasset_id: DEMO-VEH300\nstart_date: 2027-03-01\nend_date: 2028-03-01\ncoverage_limit_aed: 60000\ndeductible_aed: 500\npremium_aed: 1100",
      "policy": "customer_id: DEMO-C300\nasset_id: DEMO-VEH300\nstart_date: 2027-03-01\nend_date: 2028-03-01\ncoverage_limit_aed: 60000\ndeductible_aed: 500\ncancellation_disclosed: no",
      "evidence": "exclusions_acknowledged: yes"
    },
    {
      "id": "CASE-004",
      "title": "Conflicting document fields",
      "description": "Duplicate values and invalid dates must be investigated.",
      "quote": "customer_id: DEMO-C400\nasset_id: DEMO-VEH400\nstart_date: 2027-04-01\nend_date: 2028-04-01\ncoverage_limit_aed: 50000\ndeductible_aed: 500\npremium_aed: 950",
      "policy": "customer_id: DEMO-C400\nasset_id: DEMO-VEH400\nstart_date: 2027-04-01\nend_date: 2027-03-01\ncoverage_limit_aed: 50000\ncoverage_limit_aed: 40000\ndeductible_aed: 500\npremium_aed: 950\ncancellation_disclosed: yes",
      "evidence": "exclusions_acknowledged: yes\nidentity_verified: yes"
    }
  ],
  "recording": {
    "utc": "2026-12-19T17:06:00.846135+00:00",
    "case": "CASE-002",
    "model": "gemini-3.1-flash-lite",
    "elapsed_ms": 1070,
    "signals": [
      {
        "id": "QA-03",
        "topic": "Coverage limit",
        "status": "FAIL"
      },
      {
        "id": "QA-04",
        "topic": "Deductible",
        "status": "FAIL"
      },
      {
        "id": "QA-05",
        "topic": "Premium reconciliation",
        "status": "FAIL"
      }
    ],
    "plan": {
      "order": [
        "QA-03",
        "QA-04",
        "QA-05"
      ],
      "reason": "Verifying the maximum liability threshold is essential before assessing cost-sharing obligations or financial adjustments.",
      "request": "Please review the discrepancies identified regarding policy limits, deductible applications, and premium balancing for the reported accounts."
    },
    "tokens": {
      "promptTokenCount": 215,
      "candidatesTokenCount": 86,
      "totalTokenCount": 301
    }
  }
};
