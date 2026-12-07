import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  BookOpen,
  Scale,
  AlertTriangle,
  ChevronLeft,
  Lock,
  MapPin,
  CheckCircle2,
  Mail,
  FileText,
  Clock,
  EyeOff
} from 'lucide-react';

interface TermsPrivacyPageProps {
  onNavigate: (view: string, param?: any) => void;
  initialTab?: 'honor-code' | 'privacy' | 'meetup-rules';
}

export const TermsPrivacyPage: React.FC<TermsPrivacyPageProps> = ({ onNavigate, initialTab = 'honor-code' }) => {
  const [activeTab, setActiveTab] = useState<'honor-code' | 'privacy' | 'meetup-rules'>(initialTab);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  return (
    <div className="container page-enter" style={{ maxWidth: '900px', paddingTop: 'clamp(1rem, 2.5vw, 2rem)', paddingBottom: '5rem', display: 'flex', flexDirection: 'column', gap: '2rem' }}>
      {/* Header */}
      <div>
        <button
          onClick={() => onNavigate('home')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.35rem',
            color: '#64748B',
            fontSize: '0.82rem',
            fontWeight: 600,
            marginBottom: '0.5rem',
            cursor: 'pointer',
            background: 'none',
            border: 'none',
            padding: 0
          }}
        >
          <ChevronLeft size={16} /> Back to Home
        </button>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: 'var(--uc-blue)', fontSize: '0.8rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
          <Scale size={15} /> TradeLink Community Policies
        </div>
        <h1 style={{ fontSize: '2.1rem', fontWeight: 900, color: 'var(--text-primary)', marginTop: '0.25rem', fontFamily: 'var(--font-display)' }}>
          TradeLink Community Standards & Policies
        </h1>
        <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', lineHeight: 1.6, marginTop: '0.35rem' }}>
          Community rules, privacy information, and meetup safety guidance. This page is informational and does not certify legal compliance or imply University of Cebu endorsement.
        </p>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '0.5rem', borderBottom: '2px solid var(--border-subtle)', paddingBottom: '0.5rem', overflowX: 'auto' }}>
        {[
          { id: 'honor-code', label: 'Campus Honor Code & Terms', icon: BookOpen },
          { id: 'privacy', label: 'Data Privacy Policy (RA 10173)', icon: Lock },
          { id: 'meetup-rules', label: 'Safe Meetup Regulations', icon: MapPin }
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.45rem',
                padding: '0.65rem 1.15rem',
                borderRadius: '8px',
                fontSize: '0.85rem',
                fontWeight: isActive ? 800 : 600,
                backgroundColor: isActive ? 'var(--uc-blue)' : 'transparent',
                color: isActive ? '#FFFFFF' : 'var(--text-secondary)',
                border: 'none',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
                whiteSpace: 'nowrap'
              }}
            >
              <Icon size={16} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: HONOR CODE & TERMS */}
      {activeTab === 'honor-code' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          <div className="clean-card" style={{ padding: '1.5rem', borderLeft: '4px solid var(--uc-blue)' }}>
            <h3 style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--uc-blue)', marginBottom: '0.65rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <BookOpen size={20} /> 1. Academic Honesty & Prohibited Items
            </h3>
            <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.65 }}>
              TradeLink is designed to make educational materials and everyday student supplies affordable and accessible. To preserve academic integrity, the listing, sale, or barter of the following is <strong>strictly prohibited</strong>:
            </p>
            <ul style={{ marginTop: '0.65rem', paddingLeft: '1.25rem', fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
              <li>Current or past examination questionnaires, test keys, and answer sheets.</li>
              <li>Commissioned academic work, thesis writing services, or proxy test-taking arrangements.</li>
              <li>Counterfeit school uniforms, falsified campus passes, or forged teacher signatures.</li>
              <li>Weapons, blades, illegal drugs, prescription narcotics, vapes, tobacco, or alcohol.</li>
              <li>Stolen University property or laboratory instruments.</li>
            </ul>
            <p style={{ fontSize: '0.82rem', color: 'var(--accent-red)', fontWeight: 700, marginTop: '0.65rem' }}>
              Violations may result in content removal, account restrictions, or referral to appropriate authorities when legally required and properly authorized. TradeLink does not claim authority to impose university disciplinary sanctions.
            </p>
          </div>

          <div className="clean-card" style={{ padding: '1.5rem', borderLeft: '4px solid var(--accent-green)' }}>
            <h3 style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--accent-green)', marginBottom: '0.65rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <ShieldCheck size={20} /> 2. In-Person Settlement & Review Integrity
            </h3>
            <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.65 }}>
              Where practical, arrange exchanges in a public place chosen by both parties. TradeLink does not control or supervise in-person exchanges unless a specific written arrangement says otherwise. The seller marks the order completed only after both parties have inspected the item and confirmed payment. Buyers can then leave honest product ratings and reviews.
            </p>
            <div style={{ backgroundColor: 'var(--bg-subtle)', padding: '0.85rem', borderRadius: '8px', marginTop: '0.65rem', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              <strong>Review Farming Prohibited:</strong> Submitting fake or manipulated reviews to artificially inflate item ratings or mislead student buyers is strictly forbidden and subject to account suspension.
            </div>
          </div>

          <div className="clean-card" style={{ padding: '1.5rem', borderLeft: '4px solid #F59E0B' }}>
            <h3 style={{ fontSize: '1.15rem', fontWeight: 800, color: '#B45309', marginBottom: '0.65rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Scale size={20} /> 3. 100% Free • Zero Platform Fees
            </h3>
            <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.65 }}>
              TradeLink is a non-profit, student-first platform. We do not charge listing fees, transaction fees, or membership dues. Commercial vendors, outside resellers, and predatory price gouging are prohibited. Prices for second-hand textbooks and course gear must reflect fair, student-friendly rates.
            </p>
          </div>

          <div className="clean-card" style={{ padding: '1.5rem', borderLeft: '4px solid var(--uc-blue)' }}>
            <h3 style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--uc-blue)', marginBottom: '0.65rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <CheckCircle2 size={20} /> 4. Student Eligibility & Senior High Participation
            </h3>
            <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.65 }}>
              Any enrolled student of the University of Cebu (including Junior High, Senior High School STEM/ABM/HUMSS/TVL/GAS tracks, undergraduate colleges, Maritime academy cadets, and medical students) is welcome to register and trade. All students are bound by the UC Student Code of Discipline.
            </p>
          </div>
        </div>
      )}

      {/* TAB 2: PRIVACY POLICY (RA 10173) */}
      {activeTab === 'privacy' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          <div className="clean-card" style={{ padding: '1.5rem', backgroundColor: 'var(--bg-subtle)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--uc-blue)', fontWeight: 800, fontSize: '0.82rem', textTransform: 'uppercase' }}>
              <Lock size={15} /> Republic Act No. 10173 Compliance
            </div>
            <h3 style={{ fontSize: '1.25rem', fontWeight: 900, color: 'var(--text-primary)', marginTop: '0.25rem' }}>
              Philippine Data Privacy Act Statement
            </h3>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.6, marginTop: '0.45rem' }}>
              TradeLink respects your fundamental right to privacy. We collect and process your personal information strictly in adherence to the principles of transparency, legitimate purpose, and proportionality under the <strong>Data Privacy Act of 2012 (RA 10173)</strong> and its Implementing Rules and Regulations.
            </p>
          </div>

          <div className="clean-card" style={{ padding: '1.5rem' }}>
            <h4 style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-primary)', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <FileText size={18} color="var(--uc-blue)" /> 1. Information We Collect
            </h4>
            <ul style={{ paddingLeft: '1.25rem', fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.65 }}>
              <li><strong>Student Credentials:</strong> Official Student ID number, full name, university or personal email, campus affiliation, and course or department.</li>
              <li><strong>Verification Media:</strong> A student ID image and/or proof of enrollment may be requested for student verification. Before submitting, review the purpose, access, storage location, retention period, and deletion process described by the operator.</li>
              <li><strong>Transaction & Meetup Records:</strong> Item listings, agreed meetup checkpoints, order completions, and product reviews.</li>
              <li><strong>Communications:</strong> In-app messages and transaction coordination records. Do not send passwords, full payment credentials, or unnecessary sensitive personal information in chat.</li>
            </ul>
          </div>

          <div className="clean-card" style={{ padding: '1.5rem' }}>
            <h4 style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-primary)', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <ShieldCheck size={18} color="var(--accent-green)" /> 2. Direct Password Reset & Credential Protection
            </h4>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.65 }}>
              Student passwords are encrypted using high-cost salted cryptographic hashes (bcrypt). For enhanced student privacy and speed:
            </p>
            <ul style={{ marginTop: '0.5rem', paddingLeft: '1.25rem', fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.65 }}>
              <li><strong>Direct Reset Dispatch:</strong> Password reset requests generate a secure, temporary 4-digit numeric code dispatched directly to your registered email address.</li>
              <li><strong>No Administrator Interception:</strong> Password resets are fully automated and do <em>not</em> require manual administrator approval or human review.</li>
              <li><strong>Automatic Expiry:</strong> Reset verification tokens automatically expire after 30 minutes. Once consumed, the token hash is permanently cleared.</li>
            </ul>
          </div>

          <div className="clean-card" style={{ padding: '1.5rem' }}>
            <h4 style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-primary)', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <EyeOff size={18} color="var(--uc-blue)" /> 3. Data Storage, Confidentiality & Non-Disclosure
            </h4>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.65 }}>
              TradeLink may use hosting, storage, email, analytics, and AI service providers to operate the platform. The operator must maintain an accurate, current list of providers and disclose the relevant data categories, purposes, locations, safeguards, and retention terms. Do not assume that uploaded verification media is private or accessible only to university personnel; the operator must verify and enforce those controls in production.
            </p>
          </div>

          <div className="clean-card" style={{ padding: '1.5rem' }}>
            <h4 style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-primary)', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <Mail size={18} color="#B45309" /> 4. Your Rights as a Data Subject & Inquiries
            </h4>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.65 }}>
              Under RA 10173, you have the right to access your stored data, rectify inaccurate records, or request account deactivation and removal upon graduation. For privacy requests or questions, contact the TradeLink operator using the published support channel. Before public launch, the operator must publish its legal identity, a monitored privacy contact, and the contact details of its designated Data Protection Officer where required.
            </p>
            <div style={{ marginTop: '0.5rem', display: 'inline-flex', alignItems: 'center', gap: '0.45rem', backgroundColor: 'var(--bg-subtle)', padding: '0.5rem 0.85rem', borderRadius: '6px', fontSize: '0.82rem', fontWeight: 700, color: 'var(--uc-blue)' }}>
              <Mail size={14} /> uc.tradelink@gmail.com
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: MEETUP REGULATIONS */}
      {activeTab === 'meetup-rules' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          <div className="clean-card" style={{ padding: '1.5rem', backgroundColor: '#FEF3C7', border: '1px solid #FDE68A' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#B45309', fontWeight: 800, fontSize: '0.82rem', textTransform: 'uppercase' }}>
              <AlertTriangle size={16} /> Community Safety Policy
            </div>
            <h3 style={{ fontSize: '1.25rem', fontWeight: 900, color: '#92400E', marginTop: '0.25rem' }}>
              Daytime Public Meetup Guidelines
            </h3>
            <p style={{ fontSize: '0.85rem', color: '#78350F', lineHeight: 1.6, marginTop: '0.35rem' }}>
              Arrange exchanges in busy, public, well-lit places during hours independently confirmed with the venue. Suggested campus locations are not a guarantee of access, staffing, security, or university approval. Never assume a location is open or monitored based on an AI recommendation.
            </p>
          </div>

          <div className="clean-card" style={{ padding: '1.5rem' }}>
            <h4 style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--uc-blue)', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <MapPin size={18} /> Recommended Campus Meetup Hubs (All 8 Campuses)
            </h4>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0.75rem', marginTop: '0.5rem' }}>
              {[
                { name: 'UC Main Campus', loc: 'Main Entrance Lobby & Library Reading Lounge' },
                { name: 'UC Banilad Campus', loc: 'Canteen Atrium & Open Courtyard Benches' },
                { name: 'UC Lapu-Lapu Mandaue (LM)', loc: 'Innovation Lobby & Engineering Plaza' },
                { name: 'UC METC (Mambaling)', loc: 'Cadet Muster Deck & Student Center' },
                { name: 'UC PRI (Private High)', loc: 'High School Gate & Gymnasium Bleachers' },
                { name: 'UC Pardo-Talisay', loc: 'Student Pavilion & Main Entrance Lounge' },
                { name: 'UC South Campus', loc: 'South Campus Quadrangle & SHS Lobby' },
                { name: 'UC Medical Center (UCMC)', loc: 'Hospital Main Atrium Lobby & Med Student Lounge' }
              ].map((c) => (
                <div key={c.name} style={{ backgroundColor: 'var(--bg-subtle)', padding: '0.85rem', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                  <div style={{ fontSize: '0.84rem', fontWeight: 800, color: 'var(--text-primary)' }}>{c.name}</div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>{c.loc}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="clean-card" style={{ padding: '1.5rem' }}>
            <h4 style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--accent-green)', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <CheckCircle2 size={18} /> 5-Step In-Person Inspection Protocol
            </h4>
            <ol style={{ paddingLeft: '1.25rem', fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.7 }}>
              <li><strong>Verify in Daylight:</strong> Meet during daylight hours in a visible, agreed-upon public area.</li>
              <li><strong>Physical Inspection:</strong> Carefully inspect textbook pages, uniform sizing, or electronic equipment functionality.</li>
              <li><strong>Confirm Payment:</strong> Settle payment via Cash, GCash, Maya, or Bank Transfer in person after inspecting the item.</li>
              <li><strong>Finalize Order:</strong> The seller marks the order as complete in TradeLink once both peers confirm the exchange.</li>
              <li><strong>Submit Product Review:</strong> Leave an authentic product rating and review to guide future student peers.</li>
            </ol>
          </div>
        </div>
      )}
    </div>
  );
};
