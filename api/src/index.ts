import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { contractRoutes } from './routes/contracts';
import { documentLinkRoutes } from './routes/documentLinks';
import { paperlessRoutes } from './routes/paperless';
import { authRoutes } from './routes/auth';
import { createMatcher } from './matcher';
import { createFinderRoutes } from './routes/finder';
import { createMatcherRoutes, createSuggestionRoutes } from './routes/matcher';
import { createOverviewRoutes } from './routes/overview';
import { ingestRoutes } from './routes/ingest';
import { requireAuth } from './middleware/requireAuth';
import { requireIngestAuth } from './middleware/requireIngestAuth';
import { originCheck } from './middleware/originCheck';
import { assertAuthConfigured, isAuthEnabled, trustedProxyHops } from './services/authService';

assertAuthConfigured();

const app = express();
const PORT = process.env.PORT || 3001;

// Take the client address from X-Forwarded-For only as far as our own proxies
// wrote it. Entries sent by the client itself are ignored.
app.set('trust proxy', trustedProxyHops());

app.use(helmet());
app.use(originCheck);
app.use(morgan('combined'));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Auth routes are public (login/logout/status).
app.use('/api/auth', authRoutes);

// Protected API Routes
app.use('/api/contracts', requireAuth, contractRoutes);
app.use('/api/contracts/:id/documents', requireAuth, documentLinkRoutes);
app.use('/api/paperless', requireAuth, paperlessRoutes);

const { matcher, finder, overview } = createMatcher();
app.use('/api/suggestions', requireAuth, createSuggestionRoutes(matcher));
app.use('/api/matcher', requireAuth, createMatcherRoutes(matcher));
app.use('/api/finder', requireAuth, createFinderRoutes(finder));
app.use('/api/overview', requireAuth, createOverviewRoutes(overview));

// Document ingestion webhook for external DMS (Paperless-ngx, Papra, ...).
// Uses its own middleware so it can additionally accept a dedicated INGEST_TOKEN.
app.use('/api/ingest', requireIngestAuth, ingestRoutes);

// Health check - intentionally public (used for demo-mode detection and
// container healthchecks).
app.get('/api/health', (req, res) => {
  res.json({
    status: 'OK',
    timestamp: new Date().toISOString(),
    dataDir: process.env.CONTRACTS_DATA_DIR || './data',
    authEnabled: isAuthEnabled(),
  });
});

// Root endpoint
app.get('/', (req, res) => {
  res.json({
    message: 'Contracts API',
    version: '1.0.0',
    endpoints: {
      health: '/api/health',
      auth: '/api/auth',
      contracts: '/api/contracts',
      dataInfo: '/api/contracts/info/data',
      paperless: '/api/paperless',
      paperlessStatus: '/api/paperless/status',
      paperlessDocuments: '/api/paperless/documents/:contractId',
      ingestDocument: '/api/ingest/document'
    }
  });
});

app.listen(PORT, () => {
  // Server started successfully
  void matcher.startup();
  void finder.startup();
  void overview.startup();
});
