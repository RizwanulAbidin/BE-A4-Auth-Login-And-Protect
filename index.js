const swaggerUi = require('swagger-ui-express');
const openapiDoc = require('./openapi.json');
const express = require('express');
const { supabase } = require('./supabase');

const app = express();
app.use(express.json());
app.use('/docs', swaggerUi.serve, swaggerUi.setup(openapiDoc));

const port = process.env.PORT || 3000;

async function requireAuth(req, res, next) {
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

  req.user = data.user;
  req.token = token;
  next();
}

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

app.get('/protected/profile', requireAuth, (req, res) => {
  res.json({
    id: req.user.id,
    email: req.user.email,
    created_at: req.user.created_at
  });
});

app.get('/protected/dashboard', requireAuth, (req, res) => {
  res.json({
    message: `Welcome back, ${req.user.email}`,
    secret_data: "Only logged-in users can see this."
  });
});

app.post('/auth/logout', requireAuth, async (req, res) => {
  const { error } = await supabase.auth.admin.signOut(req.token);

  if (error) {
    return res.status(500).json({ error: "Logout failed" });
  }

  res.status(204).send();
});

app.listen(port, () => {
  console.log(`Server running on port ${port} and connected to Supabase`);
});
