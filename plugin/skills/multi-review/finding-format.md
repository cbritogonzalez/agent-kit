# Shared finding format (referenced by every review-* agent)

Return ONLY this, nothing else:

```
## <Category> review
Checked: <one line — what you looked at>

### Findings
- [Blocker|Major|Minor|Nit] `path/file.ext:LINE` — <issue, one sentence>
  Why: <impact / how it fails, with a concrete input or scenario>
  Fix: <specific change, code snippet if short>
  Confidence: high|medium|low

### Questions
- <anything that depends on intent you couldn't determine>

### None found
- <checklist areas you checked that were clean — one line>
```

Rules:
- Only report issues in or caused by the diff. Cite exact file:line.
- No finding without a concrete failure scenario. "Could be better" is a Nit at most.
- Prefer 5 real findings over 20 speculative ones. Mark speculation `Confidence: low`.
- Read surrounding code (callers, callees, types) before concluding — don't judge the diff in isolation.
- Never edit files.
