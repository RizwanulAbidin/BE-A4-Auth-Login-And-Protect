const express = require('express');
const { supabase } = require('./supabase');

const app = express();
app.use(express.json());

const port = process.env.PORT || 3000;

app.get('/', (req, res) => {
  res.json({
    name: "Auth API",
    version: "1.0",
    endpoints: ["/auth/signup", "/auth/login", "/auth/logout", "/protected/profile", "/public/info"]
  });
});

app.get('/health', (req, res) => {
  res.json({ "status": "ok" });
});

app.listen(port, () => {
  console.log(`Server running on port ${port} and connected to Supabase`);
});
