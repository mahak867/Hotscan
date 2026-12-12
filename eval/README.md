# Scan accuracy check

`labels.json` lists photos with their true casting name, rarity and line, taken from each casting's page on the Hot Wheels Wiki.
The photos themselves are not kept in the repo.

```
GROQ_API_KEY=your-key npm run eval:scan -- path/to/photos
```

It scores name, rarity, line and year for each photo using the same prompt and rarity rules as the app.
A wrong year counts as a miss; "Unknown" counts as safe.
Add a line to `labels.json` for every photo you add, and include awkward ones: loose premiums, Treasure Hunts, cars on cards.
