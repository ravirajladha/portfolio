import { useEffect } from 'react'
import ContactForm from '../components/ContactForm'
import { Reveal, WordsIn } from '../components/Motion'

// Prototype page for FormsDone: attentionisallyouneed.in/formsdone
// It takes no orders. The full site with the order form is a separate project (C:\\dev\\formsdone).
const fields = [
  ['Upload your resume', 'Resume_Asha.pdf'],
  ['Now type your work history again', 'Backend developer, 2022 to now'],
  ['Skills, one at a time', 'Java, Spring Boot, Kafka'],
  ['Create a password for this one company', 'a new one, saved for you'],
  ['Code sent to your email', '4 0 7 1 9 2'],
]
const steps = [
  { title: 'Send job links', text: 'Pick jobs you like on LinkedIn, Naukri or a company site, and share your resume. Nothing is sent without your approval.' },
  { title: 'Set up email codes once', text: 'A Gmail filter you control forwards only sign-up codes from job portals.' },
  { title: 'Get proof', text: 'A screenshot for each application, the resume that was used, and one list of everything sent.' },
]
const who = [
  ['Long company forms', 'We fill them from your approved answers.'],
  ['New accounts and email codes', 'We handle them with your permission and give you the logins.'],
  ['Codes on your phone', 'You, in one short slot that suits you.'],
  ['LinkedIn Easy Apply and Naukri Apply', 'You press submit. We never ask for those passwords.'],
]
const packs = [
  { n: 5, price: 59 },
  { n: 25, price: 449 },
  { n: 60, price: 899 },
]

export default function FormsDone() {
  useEffect(() => { document.title = 'FormsDone: we fill the long job application forms | Prototype' }, [])

  return (
    <main className="article epoch-page">
      <Reveal><p className="preprint">Appendix F · a prototype</p></Reveal>
      <WordsIn text="FormsDone: you send the job link, we fill the form" />
      <Reveal><p className="tagline">Company career sites ask for the same details every time. FormsDone is a service I'm building for developers who are changing jobs and have no time for those forms.</p></Reveal>

      <Reveal className="fd-tv-wrap">
        <div className="fd-tv" role="img" aria-label="A television showing a long job application form, filled in and stamped Submitted">
          <div className="fd-screen">
            <p className="fd-form-head"><span>Application form</span><span>Page 3 of 7</span></p>
            {fields.map(([label, value], i) => (
              <div className="fd-field" key={label}>
                <span>{label}</span>
                <b><i style={{ animationDelay: `${0.6 + i * 0.6}s` }}>{value}</i></b>
              </div>
            ))}
            <span className="fd-stamp">Submitted</span>
          </div>
          <div className="fd-panel"><span className="fd-knob" /><span className="fd-knob" /><span className="fd-speaker" /></div>
        </div>
      </Reveal>

      <Reveal className="epoch-cta">
        <a className="button primary" href="#interested">Tell me if you'd use this</a>
        <p className="mono small">Prototype · not taking orders yet</p>
      </Reveal>

      <section className="paper-section">
        <Reveal><h2><span>F.1</span>How it will work</h2></Reveal>
        <div className="cards">
          {steps.map((s, i) => (
            <Reveal key={s.title} delay={i * 0.05}><div className="card"><h3>{i + 1}. {s.title}</h3><p>{s.text}</p></div></Reveal>
          ))}
        </div>
      </section>

      <section className="paper-section">
        <Reveal><h2><span>F.2</span>Who does what</h2></Reveal>
        <Reveal>
          <dl className="fd-who">
            {who.map(([what, how]) => <div key={what}><dt>{what}</dt><dd>{how}</dd></div>)}
          </dl>
        </Reveal>
      </section>

      <section className="paper-section">
        <Reveal><h2><span>F.3</span>Planned prices</h2></Reveal>
        <div className="cards">
          {packs.map((p, i) => (
            <Reveal key={p.n} delay={i * 0.05}><div className="card"><h3>{p.n} applications</h3><p className="fd-price">₹{p.price}</p></div></Reveal>
          ))}
        </div>
        <Reveal><p className="small fd-note">Paid once, no subscription. Prices may change before launch. AI software helps fill the forms and a person checks each one. No one can promise you an interview.</p></Reveal>
      </section>

      <section className="paper-section" id="interested">
        <Reveal><h2><span>F.4</span>Interested?</h2></Reveal>
        <Reveal><p>Leave your email and I'll write to you when it's ready to try. Please don't send a resume or any password.</p></Reveal>
        <Reveal><ContactForm about={{
          placeholder: 'The role you want, and which application forms take you the longest',
          button: "I'm interested →",
          thanks: "Thank you. I'll email you when FormsDone is ready to try.",
        }} /></Reveal>
      </section>
    </main>
  )
}
