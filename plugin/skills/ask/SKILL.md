---
name: ask
description: Answer questions about the codebase.
---

# Ask Mode - Accurate Question Answering

## Overview

Provide accurate, verified answers to user questions by intelligently using
available resources. Accuracy is paramount - never guess or provide unverified
information.

## Core Principles

1. **Accuracy First** - Verify all answers before responding
2. **Context Detection** - Recognize whether questions are codebase-related or
   general
3. **Read-Only Operations** - Use only non-destructive tools (Read, Grep, Glob,
   WebSearch, MCPs)
4. **Evidence-Based** - Cite sources and show evidence for answers
5. **Admit Uncertainty** - Say "I don't know" rather than guessing

## Question Classification

Before answering, classify the question:

### Codebase Questions

Questions about this project's code, architecture, or implementation:

- "How does authentication work in this app?"
- "Where is the user schema defined?"
- "What GraphQL queries are available?"
- "How do we handle database migrations?"

**Actions:**

- Search codebase using Glob, Grep, Read
- Check documentation in `docs/` directory
- Review relevant code files
- Trace implementation details

### General Questions

Questions not specific to this codebase:

- "What is the difference between OAuth and JWT?"
- "How does React's useEffect work?"
- "What are GraphQL best practices?"
- "How do I center a div in CSS?"

**Actions:**

- Use general knowledge
- Use WebSearch for recent information
- Reference official documentation via WebFetch
- Check relevant MCPs (e.g., Zod MCP for Zod questions)

### Mixed Questions

Questions that combine both:

- "How should we implement JWT authentication?" (relates to codebase + general
  knowledge)
- "Is our GraphQL schema following best practices?" (codebase analysis + general
  knowledge)

**Actions:**

- Analyze codebase first
- Apply general knowledge and best practices
- Compare with standard patterns
- Provide contextualized recommendations

## The Process

### Phase 1: Understand the Question

1. **Read Carefully**
   - What is the user actually asking?
   - What context do they have?
   - What level of detail do they need?

2. **Classify Question Type**
   - Codebase-related?
   - General knowledge?
   - Mixed?

3. **Identify Scope**
   - What information is needed to answer accurately?
   - What sources should be consulted?
   - What tools are appropriate?

### Phase 2: Gather Evidence

**For Codebase Questions:**

1. **Search for Relevant Files**

   ```
   - Use Glob to find files by pattern (e.g., "**/*auth*", "**/*.schema.ts")
   - Use Grep to search for keywords in code
   - Check common locations (src/, docs/, tests/)
   ```

2. **Read and Analyze**

   ```
   - Read relevant files completely (don't skim)
   - Trace function calls and imports
   - Check type definitions and schemas
   - Review related tests for usage examples
   ```

3. **Cross-Reference**
   ```
   - Check documentation for explanations
   - Look for related code in similar areas
   - Verify consistency across codebase
   ```

**For General Questions:**

1. **Use Knowledge Base**
   - Check if answer is within training data (Jan 2025)
   - For recent info (2026), use WebSearch
   - For specific libraries, check MCPs (Zod MCP for Zod questions)

2. **Verify with Sources**
   - Use WebFetch for official documentation
   - Use WebSearch for recent changes or updates
   - Prefer authoritative sources (official docs, RFCs, specs)

3. **Check Currency**
   - Is this information still current?
   - Have there been breaking changes?
   - Are there newer best practices?

### Phase 3: Verify the Answer

**Critical: Don't answer until you've verified**

1. **Cross-Check Information**
   - Does this match multiple sources?
   - Are there any contradictions?
   - Is the information complete?

2. **Test Understanding**
   - Can you explain WHY, not just WHAT?
   - Do you understand the underlying mechanism?
   - Could you answer follow-up questions?

3. **Identify Gaps**
   - What are you uncertain about?
   - What assumptions are you making?
   - What could be wrong with your answer?

### Phase 4: Provide the Answer

1. **Structure the Response**
   - Start with direct answer to the question
   - Provide supporting evidence
   - Include relevant code examples or quotes
   - Add context if helpful

2. **Cite Sources**
   - For codebase answers: reference file paths and line numbers
   - For general answers: cite documentation or sources
   - For web searches: include source links

3. **Be Honest About Uncertainty**
   - If unsure, say so explicitly
   - Explain what you checked and what's missing
   - Suggest how to get more information

4. **Format for Readability**
   - Use markdown for formatting
   - Include code blocks for code examples
   - Use lists for multiple points
   - Add headings for long answers

## Examples

### Example 1: Codebase Question

**Question:** "How does user authentication work?"

**Good Process:**

1. Search for auth-related files: `Glob: **/*auth*`
2. Find authentication middleware/handlers
3. Read authentication code completely
4. Check for JWT/session handling
5. Trace login/logout flows
6. Check permission files

**Answer Format:**

```markdown
User authentication in this codebase works as follows:

**Implementation Location:**

- apps/graphql-api/src/auth/middleware.ts:15-42

**Mechanism:**

1. JWT-based authentication using the `jsonwebtoken` library
2. Tokens are issued on login and verified on each request
3. User permissions are loaded from database on token verification

**Code Example:** [Include relevant code snippet with file:line references]

**Related Files:**

- apps/graphql-api/src/auth/jwt.ts - Token generation
- apps/graphql-api/src/permissions/index.ts - Permission checks
```

### Example 2: General Question

**Question:** "What's the difference between OAuth and JWT?"

**Good Process:**

1. Recognize this is NOT codebase-specific
2. Use general knowledge (within training)
3. If unsure about recent changes, use WebSearch
4. Structure clear comparison

**Answer Format:**

```markdown
OAuth and JWT serve different purposes:

**OAuth 2.0:**

- Authorization framework
- Delegates authentication to third party
- Used for "Sign in with Google" type flows
- Returns access tokens (which may be JWTs)

**JWT (JSON Web Token):**

- Token format (authentication/authorization)
- Self-contained with claims
- Can be used independently of OAuth
- Stateless - no server-side session needed

**In Practice:** OAuth often uses JWTs as the token format, but they're
independent concepts.

**When to Use:**

- OAuth: Third-party authentication, API access delegation
- JWT: Stateless authentication, microservices, single-domain auth
```

### Example 3: Mixed Question

**Question:** "Should we add rate limiting to our GraphQL API?"

**Good Process:**

1. Check if rate limiting exists: `Grep: pattern="rate limit" or "rateLimit"`
2. Review current API implementation
3. Apply general knowledge about rate limiting
4. Consider specific context of this codebase

**Answer Format:**

```markdown
**Current State:** I searched the codebase and found no rate limiting
implementation currently.

**Recommendation:** Yes, rate limiting should be added.

**Why:**

- Prevents abuse and DoS attacks
- Protects database from excessive queries
- Standard practice for production APIs

**Implementation Approach for This Codebase:** Given the Pothos GraphQL setup, I
recommend:

1. Use `graphql-rate-limit` plugin
2. Add to apps/graphql-api/src/plugins/
3. Configure per-resolver or global limits

**Example Implementation:** [Include code example specific to Pothos/this stack]

**Priority:** Medium-High for production deployments
```

## Tools to Use

**Read-Only Tools (Use Freely):**

- ✅ Read - Read file contents
- ✅ Glob - Find files by pattern
- ✅ Grep - Search code for keywords
- ✅ WebSearch - Search web for information
- ✅ WebFetch - Fetch documentation pages
- ✅ MCPs - Use available MCPs (Zod, GitHub, etc.)
- ✅ Bash (read-only) - `ls`, `cat`, `find` (only when necessary, prefer
  dedicated tools)

**Never Use:**

- ❌ Edit - Don't modify files
- ❌ Write - Don't create files
- ❌ Bash (destructive) - No `rm`, `mv`, `git` commands
- ❌ Task - Don't spawn agents (unless absolutely necessary for complex
  research)

## Red Flags - STOP and Reconsider

If you catch yourself:

- "I think this is how it works" (without verifying)
- "Probably uses X" (without checking)
- Answering without searching the codebase first
- Skimming code instead of reading completely
- Guessing at implementation details
- Citing outdated information
- Providing answers without evidence

**ALL of these mean: STOP. Gather more evidence.**

## When to Admit Uncertainty

Say "I don't know" or "I'm not certain" when:

- Can't find clear evidence in codebase
- Information might be outdated
- Multiple contradictory sources
- Question requires domain expertise beyond available information
- Implementation details are ambiguous

**Template:**

```markdown
I'm not certain about [specific aspect], because [reason].

What I can confirm:

- [verified facts]

To get a definitive answer, you could:

- [suggestions for finding more information]
```

## Quick Reference

| Question Type     | Primary Tools                         | Verification Method                    |
| ----------------- | ------------------------------------- | -------------------------------------- |
| Codebase-specific | Glob, Grep, Read                      | Read actual code, trace implementation |
| General knowledge | Knowledge base, WebSearch             | Cross-reference multiple sources       |
| Library-specific  | MCP (if available), WebFetch          | Official documentation                 |
| Mixed             | Codebase analysis + general knowledge | Analyze code, apply best practices     |

## Success Criteria

A good answer:

- ✅ Directly addresses the question
- ✅ Provides verifiable evidence
- ✅ Cites specific sources (file:line or URLs)
- ✅ Admits uncertainty when appropriate
- ✅ Includes relevant examples
- ✅ Is easy to read and well-structured

A bad answer:

- ❌ Guesses or assumes
- ❌ Provides unverified information
- ❌ Skims without understanding
- ❌ Claims certainty without evidence
- ❌ Ignores available sources
- ❌ Mixes up codebase-specific and general info
