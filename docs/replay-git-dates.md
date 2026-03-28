# Replay commit timestamps

All replay commits should use **author and committer timestamps on 2026-03-28** between **10:00** and **23:40** in your local timezone, strictly increasing for believable order.

Example:

```bash
export GIT_AUTHOR_DATE='2026-03-28T12:00:00+02:00'
export GIT_COMMITTER_DATE='2026-03-28T12:00:00+02:00'
git commit -m "Your message"
```

Unset when returning to normal work:

```bash
unset GIT_AUTHOR_DATE GIT_COMMITTER_DATE
```
