import { useEffect, useState } from 'react';
import AdminPage from '@/pages/AdminPage';
import HomePage from '@/pages/HomePage';
import SubjectPage from '@/pages/SubjectPage';
import TopicDetailPage from '@/pages/TopicDetailPage';
import MaterialPage from '@/pages/MaterialPage';
import LearnPage from '@/pages/LearnPage';
import ActivityPage from '@/pages/ActivityPage';
import { TtsProvider } from '@/lib/tts';
import { getSubjectBySlug } from '@/lib/subjects';

function usePath(): string {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  return path;
}

function navigate(to: string) {
  window.history.pushState(null, '', to);
  window.dispatchEvent(new PopStateEvent('popstate'));
  window.scrollTo(0, 0);
}

export default function App() {
  const path = usePath();
  let content: React.ReactNode;

  if (path === '/admin') {
    content = <AdminPage />;
  } else {
    // Legacy student quiz link — still works, shows the quiz directly.
    const learnMatch = path.match(/^\/learn\/([^/]+)\/?$/);
    const subjectMatch = path.match(/^\/subjects\/([a-z]+)\/?$/);
    const topicMatch = path.match(/^\/subjects\/([a-z]+)\/topics\/([^/]+)\/?$/);
    const materialMatch = path.match(/^\/subjects\/([a-z]+)\/topics\/([^/]+)\/material\/?$/);
    const activityMatch = path.match(/^\/subjects\/([a-z]+)\/topics\/([^/]+)\/activities\/([a-z_]+)\/?$/);

    if (learnMatch) {
      content = <LearnPage slug={decodeURIComponent(learnMatch[1])} navigate={navigate} />;
    } else if (subjectMatch) {
      content = <SubjectPage subjectSlug={subjectMatch[1]} navigate={navigate} />;
    } else if (topicMatch) {
      content = (
        <TopicDetailPage
          subjectSlug={topicMatch[1]}
          topicSlug={decodeURIComponent(topicMatch[2])}
          navigate={navigate}
        />
      );
    } else if (materialMatch) {
      content = (
        <MaterialPage
          subjectSlug={materialMatch[1]}
          topicSlug={decodeURIComponent(materialMatch[2])}
          navigate={navigate}
        />
      );
    } else if (activityMatch) {
      content = (
        <ActivityPage
          subjectSlug={activityMatch[1]}
          topicSlug={decodeURIComponent(activityMatch[2])}
          activityType={activityMatch[3]}
          navigate={navigate}
        />
      );
    } else {
      content = <HomePage navigate={navigate} />;
    }
  }

  return <TtsProvider>{content}</TtsProvider>;
}

// Re-export so TopicDetailPage's subject validation stays centralized.
export { getSubjectBySlug };
