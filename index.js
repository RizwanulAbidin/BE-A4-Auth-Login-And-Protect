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

app.post('/auth/signup', async (req, res) => {
  const email = req.body.email;
  const password = req.body.password;

  if (!email || !password) {
    return res.status(400).json({ error: "Email and password are required" });
  }

  const { data, error } = await supabase.auth.signUp({ email, password });

  if (error) {
    return res.status(400).json({ error: error.message });
  }

  res.status(201).json({ user: data.user });
});

app.post('/auth/login', async (req, res) => {
  const email = req.body.email;
  const password = req.body.password;

  if (!email || !password) {
    return res.status(400).json({ error: "Email and password are required" });
  }

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    return res.status(401).json({ error: "Invalid login credentials" });
  }

  res.json({
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
    user: { id: data.user.id, email: data.user.email }
  });
});

app.get('/public/info', (req, res) => {
  res.json({ message: "Welcome stranger! This info is public." });
});

app.get('/protected/profile', async (req, res) => {
  const authHeader = req.headers.authorization;

  if (!authHeader) {
    return res.status(401).json({ error: "Access token required" });
  }

  const parts = authHeader.split(' ');

  if (parts.length !== 2 || parts[0] !== 'Bearer' || !parts[1]) {
    return res.status(401).json({ error: "Access token required" });
  }

  const token = parts[1];

  const { data, error } = await supabase.auth.getUser(token);

  if (error || !data.user) {
    return res.status(401).json({ error: "Invalid or expired token" });
  }

  res.json({
    id: data.user.id,
    email: data.user.email,
    created_at: data.user.created_at
  });

});

app.listen(port, () => {
  console.log(`Server running on port ${port} and connected to Supabase`);
});
