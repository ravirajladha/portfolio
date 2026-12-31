import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router'
import Layout from './components/Layout'
import Home from './pages/Home'
import Blog from './pages/Blog'
import Projects from './pages/Projects'
import Post from './pages/Post'
import NotFound from './pages/NotFound'
import Epoch from './pages/Epoch'
import FormsDone from './pages/FormsDone'
import Admin from './pages/Admin'
import { BitsHome, BitsSubject } from './pages/Bits'
import { LearnHome, TrackPage, LessonPage } from './pages/Learn'
import { LabHome, LabPiece } from './pages/Lab'
import { DailyDigest, DailyHome } from './pages/Daily'
import { preload } from './lib/digest'
import './styles.css'
import './design.css'
import './cinema.css'
import './papers.css'
import './lab.css'
import './admin.css'
import './formsdone.css'
import './bits.css'

// Daily pages arrive as finished HTML; load their data first so React's first render matches what is on screen.
preload(location.pathname).catch(() => {}).finally(() => createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="projects" element={<Projects />} />
          <Route path="blog" element={<Blog />} />
          <Route path="blog/:slug" element={<Post />} />
          <Route path="learn" element={<LearnHome />} />
          <Route path="learn/:track" element={<TrackPage />} />
          <Route path="learn/:track/:category/:lesson" element={<LessonPage />} />
          <Route path="lab" element={<LabHome />} />
          <Route path="lab/:slug" element={<LabPiece />} />
          <Route path="daily" element={<DailyHome />} />
          <Route path="daily/:date" element={<DailyDigest />} />
          <Route path="epoch" element={<Epoch />} />
          <Route path="formsdone" element={<FormsDone />} />
          <Route path="bits" element={<BitsHome />} />
          <Route path="bits/:subject" element={<BitsSubject />} />
          <Route path="admin" element={<Admin />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </BrowserRouter>
  </StrictMode>,
))
