import { useState } from "react";
import type { Project } from "./types";
import Home from "./components/Home";
import Editor from "./components/Editor";

export default function App() {
  const [project, setProject] = useState<Project | null>(null);
  return project ? (
    <Editor key={project.id} project={project} onExit={() => setProject(null)} />
  ) : (
    <Home onOpen={setProject} />
  );
}
