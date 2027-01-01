import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileBarChart2,
  Loader2,
  Mic,
  MicOff,
  RefreshCw,
  Send,
  SkipForward,
  StopCircle,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  ArrowLeft,
} from "lucide-react";
import { api } from "../lib/api.js";
import { createInterviewSocket } from "../lib/ws.js";
import {
  createSpeechRecognizer,
  createSpeechSynthesizer,
  isSpeechRecognitionSupported,
} from "../lib/speech.js";
import { CodeContextPanel } from "../components/CodeContextPanel.jsx";

function formatTopicLabel(topic) {
  if (!topic) return "General";
  return String(topic)
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function getLatestInterviewerTurn(transcript = []) {
  for (let i = transcript.length - 1; i >= 0; i -= 1) {
    if (transcript[i]?.role === "interviewer") {
      return transcript[i];
    }
  }
  return null;
}

export function InterviewRoom() {
  const { id } = useParams();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [repo, setRepo] = useState(null);
  const [mode, setMode] = useState("text");
  const [difficulty, setDifficulty] = useState("mid");
  const [status, setStatus] = useState("in_progress");
  const [questionIndex, setQuestionIndex] = useState(1);
  const [totalTarget, setTotalTarget] = useState(8);
  const [currentQuestion, setCurrentQuestion] = useState(null);
  const [latestEvaluation, setLatestEvaluation] = useState(null);
  const [transcript, setTranscript] = useState([]);

  // Live WS & evaluation states
  const [wsStatus, setWsStatus] = useState("connecting");
  const [evaluating, setEvaluating] = useState(false);
  const [turnError, setTurnError] = useState("");
  const [turnErrorCode, setTurnErrorCode] = useState("");
  const [transcriptOpen, setTranscriptOpen] = useState(false);

  // Voice & Draft Answer states
  const [draftAnswer, setDraftAnswer] = useState("");
  const [interimText, setInterimText] = useState("");
  const [listening, setListening] = useState(false);
  const [aiSpeaking, setAiSpeaking] = useState(false);
  const [muted, setMuted] = useState(false);
  const [speechWarning, setSpeechWarning] = useState("");

  const socketRef = useRef(null);
  const recognizerRef = useRef(null);
  const synthesizerRef = useRef(null);
  const questionStartTimeRef = useRef(Date.now());
  const lastSpokenTextRef = useRef("");
  const modeRef = useRef("text");

  const speechInputSupported = isSpeechRecognitionSupported();

  // Initialize speech synthesizer & recognizer
  useEffect(() => {
    const synth = createSpeechSynthesizer();
    synthesizerRef.current = synth;

    const recognizer = createSpeechRecognizer({
      onInterim: (text) => setInterimText(text),
      onFinal: (finalChunk) => {
        if (!finalChunk) return;
        setDraftAnswer((prev) => (prev ? `${prev.trim()} ${finalChunk}` : finalChunk));
      },
      onError: (msg) => {
        if (msg) setSpeechWarning(msg);
      },
      onStateChange: (isListening) => setListening(isListening),
    });
    recognizerRef.current = recognizer;

    return () => {
      recognizer.destroy();
      synth.destroy();
    };
  }, []);

  const speakText = (text) => {
    if (!text || !synthesizerRef.current || muted) return;
    if (lastSpokenTextRef.current === text) return;
    lastSpokenTextRef.current = text;
    synthesizerRef.current.speak(text, {
      onStart: () => setAiSpeaking(true),
      onEnd: () => setAiSpeaking(false),
    });
  };

  // Load initial interview session + repo details over REST (resumes seamlessly on refresh)
  useEffect(() => {
    let active = true;
    async function loadInterview() {
      setLoading(true);
      setLoadError("");
      try {
        const data = await api.get(`/api/interviews/${id}`);
        if (!active) return;
        const iv = data.interview;
        setRepo(iv.repoId || null);
        setMode(iv.mode || "text");
        modeRef.current = iv.mode || "text";
        setDifficulty(iv.difficulty || "mid");
        setStatus(iv.status || "in_progress");
        setQuestionIndex(iv.currentQuestionIndex || 1);
        setTotalTarget(iv.targetQuestionCount || 8);
        setLatestEvaluation(iv.latestEvaluation || null);
        setTranscript(iv.transcript || []);
        const latestQ = getLatestInterviewerTurn(iv.transcript || []);
        setCurrentQuestion(latestQ);
        questionStartTimeRef.current = Date.now();
      } catch (err) {
        if (active) setLoadError(err.message || "Could not load interview session.");
      } finally {
        if (active) setLoading(false);
      }
    }
    loadInterview();
    return () => {
      active = false;
    };
  }, [id]);

  // Connect WebSocket once initial session REST fetch settles cleanly
  useEffect(() => {
    if (loading || loadError) return undefined;

    const socket = createInterviewSocket({
      interviewId: id,
      onStatusChange: (nextStatus) => {
        setWsStatus(nextStatus);
        if (nextStatus === "connected") {
          setTurnError((prev) =>
            prev.includes("Live connection") ? "" : prev
          );
        }
      },
      onError: (msg) => {
        setTurnError(msg);
        setTurnErrorCode("");
      },
      onMessage: (msg) => {
        if (msg.type === "session_state") {
          setStatus(msg.status);
          setQuestionIndex(msg.questionIndex);
          setTotalTarget(msg.totalTarget);
          setCurrentQuestion(msg.currentQuestion || null);
          setLatestEvaluation(msg.latestEvaluation || null);
          setTranscript(msg.transcript || []);
          setEvaluating(false);
          questionStartTimeRef.current = Date.now();
          if (
            modeRef.current === "voice" &&
            msg.status === "in_progress" &&
            msg.currentQuestion?.text
          ) {
            speakText(msg.currentQuestion.text);
          }
          return;
        }

        if (msg.type === "evaluating") {
          setEvaluating(true);
          setTurnError("");
          setTurnErrorCode("");
          return;
        }

        if (msg.type === "turn_result") {
          setEvaluating(false);
          setTurnError("");
          setTurnErrorCode("");
          setDraftAnswer("");
          setInterimText("");
          recognizerRef.current?.stop();

          setStatus(msg.status);
          setQuestionIndex(msg.questionIndex);
          setTotalTarget(msg.totalTarget);
          setLatestEvaluation(msg.evaluation || null);
          setTranscript(msg.transcript || []);

          if (msg.status === "completed") {
            setCurrentQuestion(msg.closingMessage || getLatestInterviewerTurn(msg.transcript));
            if (modeRef.current === "voice" && msg.closingMessage?.text) {
              speakText(msg.closingMessage.text);
            }
          } else if (msg.nextQuestion) {
            setCurrentQuestion(msg.nextQuestion);
            questionStartTimeRef.current = Date.now();
            if (modeRef.current === "voice" && msg.nextQuestion.text) {
              speakText(msg.nextQuestion.text);
            }
          }
          return;
        }

        if (msg.type === "session_ended") {
          setEvaluating(false);
          setStatus("completed");
          recognizerRef.current?.stop();
          synthesizerRef.current?.stop();
          return;
        }

        if (msg.type === "error") {
          setEvaluating(false);
          setTurnError(msg.message || "Interview server encountered an error.");
          setTurnErrorCode(msg.code || "");
        }
      },
    });

    socketRef.current = socket;
    return () => {
      socket.close();
      socketRef.current = null;
    };
  }, [id, loading, loadError]);

  const handleToggleMute = () => {
    const nextMuted = !muted;
    setMuted(nextMuted);
    synthesizerRef.current?.setMuted(nextMuted);
    if (nextMuted) setAiSpeaking(false);
  };

  const handleToggleMic = () => {
    setSpeechWarning("");
    if (!recognizerRef.current) return;
    if (listening) {
      recognizerRef.current.stop();
    } else {
      synthesizerRef.current?.stop();
      setAiSpeaking(false);
      recognizerRef.current.start();
    }
  };

  const handleSubmitAnswer = (e) => {
    if (e) e.preventDefault();
    const combined = [draftAnswer.trim(), interimText.trim()].filter(Boolean).join(" ").trim();
    if (!combined || evaluating || status !== "in_progress") return;

    recognizerRef.current?.stop();
    synthesizerRef.current?.stop();
    setAiSpeaking(false);
    setTurnError("");
    setTurnErrorCode("");

    const durationSec = Math.max(
      1,
      Math.round((Date.now() - questionStartTimeRef.current) / 1000)
    );

    const sent = socketRef.current?.send({
      type: "answer",
      text: combined,
      durationSec,
    });

    if (!sent) {
      setTurnError("Live connection is offline. Click Reconnect and retry submitting.");
    } else {
      setDraftAnswer(combined);
      setInterimText("");
    }
  };

  const handleSkip = () => {
    if (evaluating || status !== "in_progress") return;
    recognizerRef.current?.stop();
    synthesizerRef.current?.stop();
    setTurnError("");
    setTurnErrorCode("");

    const sent = socketRef.current?.send({ type: "skip" });
    if (!sent) {
      setTurnError("Live connection is offline. Click Reconnect to continue.");
    }
  };

  const handleEndInterview = async () => {
    if (status === "completed") return;
    recognizerRef.current?.stop();
    synthesizerRef.current?.stop();

    const sent = !evaluating && socketRef.current?.send({ type: "end_session" });
    if (!sent) {
      try {
        await api.post(`/api/interviews/${id}/end`);
        setEvaluating(false);
        setStatus("completed");
      } catch (err) {
        setTurnError(err.message || "Failed to end interview.");
      }
    }
  };

  if (loading) {
    return (
      <div className="py-24 flex items-center justify-center gap-2.5 text-sm text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin text-teal-600" />
        <span>Loading interview room...</span>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="max-w-xl mx-auto py-12 space-y-4">
        <Link
          to="/dashboard"
          className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Dashboard
        </Link>
        <div className="p-5 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2.5 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{loadError}</span>
        </div>
      </div>
    );
  }

  const candidateTurns = transcript.filter(
    (t) => t.role === "user" || t.role === "candidate"
  );
  const scoredTurns = candidateTurns.filter((t) => typeof t.score === "number");
  const averageScore =
    scoredTurns.length > 0
      ? (
          scoredTurns.reduce((sum, t) => sum + t.score, 0) / scoredTurns.length
        ).toFixed(1)
      : null;

  return (
    <div className="space-y-5">
      {/* Top Status Bar */}
      <header className="bg-white border border-slate-200 rounded-2xl px-4 sm:px-5 py-3.5 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <Link
            to="/dashboard"
            className="text-slate-400 hover:text-slate-700 transition-colors"
            title="Back to Dashboard"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate">
              {repo?.fullName || "GitViva Interview"}
            </h1>
            <p className="text-[11px] text-slate-500 capitalize">
              {mode} mode • {difficulty} level
            </p>
          </div>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
            Q{questionIndex} / {totalTarget}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* WS status */}
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
              wsStatus === "connected"
                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                : wsStatus === "connecting" || wsStatus === "reconnecting"
                ? "bg-amber-50 text-amber-700 border border-amber-200"
                : "bg-red-50 text-red-700 border border-red-200"
            }`}
          >
            {wsStatus === "connected" ? (
              <Wifi className="h-3 w-3" />
            ) : (
              <WifiOff className="h-3 w-3" />
            )}
            <span className="capitalize">{wsStatus}</span>
          </span>

          {wsStatus === "disconnected" && status === "in_progress" && (
            <button
              type="button"
              onClick={() => socketRef.current?.reconnect()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Reconnect</span>
            </button>
          )}

          {/* Mute TTS */}
          <button
            type="button"
            onClick={handleToggleMute}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            title={muted ? "Unmute interviewer voice" : "Mute interviewer voice"}
          >
            {muted ? (
              <VolumeX className="h-3.5 w-3.5 text-slate-400" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 text-teal-600" />
            )}
            <span className="hidden sm:inline">{muted ? "Muted" : "Voice On"}</span>
          </button>

          {status === "in_progress" && (
            <button
              type="button"
              onClick={handleEndInterview}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 transition-colors"
            >
              <StopCircle className="h-3.5 w-3.5" />
              <span>End Interview</span>
            </button>
          )}
        </div>
      </header>

      {/* Two-column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Interviewer + Controls + Transcript */}
        <div className="lg:col-span-7 space-y-4">
          {status === "completed" ? (
            <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm space-y-5">
              <div className="flex items-start gap-3">
                <div className="h-10 w-10 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-slate-900">
                    Interview Completed
                  </h2>
                  <p className="text-sm text-slate-600 mt-1">
                    {currentQuestion?.text ||
                      "Your technical viva session has ended and the full transcript is saved."}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
                  <span className="text-xs text-slate-500 block">Turns Answered</span>
                  <span className="text-lg font-bold text-slate-900">
                    {candidateTurns.length}
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
                  <span className="text-xs text-slate-500 block">Avg Turn Score</span>
                  <span className="text-lg font-bold text-teal-700">
                    {averageScore ? `${averageScore} / 10` : "N/A"}
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 col-span-2 sm:col-span-1">
                  <span className="text-xs text-slate-500 block">Repository</span>
                  <span className="text-sm font-semibold text-slate-900 truncate block">
                    {repo?.fullName}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap gap-3 pt-2">
                <Link
                  to={`/reports/${id}`}
                  className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-700 transition-colors"
                >
                  <FileBarChart2 className="h-4 w-4" />
                  <span>View Performance Report</span>
                </Link>
                <Link
                  to="/dashboard"
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  Back to Dashboard
                </Link>
              </div>
            </section>
          ) : (
            <>
              {/* Active Interviewer Prompt Card */}
              <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center rounded-full bg-teal-50 border border-teal-200 px-2.5 py-0.5 text-xs font-semibold text-teal-700">
                      {formatTopicLabel(currentQuestion?.topic)}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                        evaluating
                          ? "text-amber-700"
                          : aiSpeaking
                          ? "text-teal-700"
                          : listening
                          ? "text-rose-600"
                          : "text-slate-500"
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          evaluating
                            ? "bg-amber-500 animate-pulse"
                            : aiSpeaking
                            ? "bg-teal-500 animate-pulse"
                            : listening
                            ? "bg-rose-500 animate-ping"
                            : "bg-slate-300"
                        }`}
                      />
                      {evaluating
                        ? "Evaluating Answer..."
                        : aiSpeaking
                        ? "AI Speaking"
                        : listening
                        ? "Listening..."
                        : "Waiting for Answer"}
                    </span>
                  </div>

                  {currentQuestion?.text && synthesizerRef.current?.supported && !muted && (
                    <button
                      type="button"
                      onClick={() => {
                        lastSpokenTextRef.current = "";
                        speakText(currentQuestion.text);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-teal-700"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                      <span>Read Aloud</span>
                    </button>
                  )}
                </div>

                <p className="text-base sm:text-lg font-medium text-slate-900 leading-relaxed">
                  {currentQuestion?.text || "Waiting for question..."}
                </p>
              </section>

              {/* Latest Evaluation Feedback Banner */}
              {latestEvaluation && (
                <section className="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Previous Answer Feedback
                    </span>
                    <span className="rounded-full bg-white border border-slate-200 px-2.5 py-0.5 text-xs font-bold text-teal-700">
                      Score: {latestEvaluation.evaluationScore} / 10
                    </span>
                  </div>
                  <p className="text-sm text-slate-700">{latestEvaluation.feedback}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {(latestEvaluation.strengths || []).map((s, idx) => (
                      <span
                        key={idx}
                        className="text-[11px] bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full"
                      >
                        + {s}
                      </span>
                    ))}
                    {(latestEvaluation.missingPoints || []).map((m, idx) => (
                      <span
                        key={idx}
                        className="text-[11px] bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 rounded-full"
                      >
                        Missing: {m}
                      </span>
                    ))}
                  </div>
                </section>
              )}

              {/* Error Banners */}
              {turnError && (
                <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-start justify-between gap-3 text-sm text-red-700">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <div>
                      <span>{turnError}</span>
                      {(turnErrorCode === "QUOTA_EXHAUSTED" ||
                        turnErrorCode === "RATE_LIMITED" ||
                        turnErrorCode === "INVALID_API_KEY") && (
                        <Link
                          to="/settings"
                          className="ml-2 font-semibold underline hover:text-red-900"
                        >
                          Add Free AI Studio Key
                        </Link>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setTurnError("");
                      setTurnErrorCode("");
                    }}
                    className="text-xs font-medium underline shrink-0"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {speechWarning && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
                  {speechWarning}
                </div>
              )}

              {/* Voice + Text Answer Controls */}
              <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={handleToggleMic}
                      disabled={evaluating || !speechInputSupported}
                      className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition-all disabled:opacity-50 ${
                        listening
                          ? "bg-rose-600 text-white shadow-sm hover:bg-rose-700"
                          : "bg-slate-900 text-white hover:bg-slate-800"
                      }`}
                    >
                      {listening ? (
                        <>
                          <MicOff className="h-3.5 w-3.5" />
                          <span>Stop Microphone</span>
                        </>
                      ) : (
                        <>
                          <Mic className="h-3.5 w-3.5" />
                          <span>
                            {speechInputSupported
                              ? "Answer by Voice"
                              : "Voice Input Unsupported"}
                          </span>
                        </>
                      )}
                    </button>

                    {interimText && (
                      <span className="text-xs italic text-slate-500 truncate max-w-xs">
                        “{interimText}”
                      </span>
                    )}
                  </div>

                  {!speechInputSupported && (
                    <span className="text-[11px] text-slate-500">
                      Type your answer below (Chrome/Edge supports live mic)
                    </span>
                  )}
                </div>

                <form onSubmit={handleSubmitAnswer} className="space-y-3">
                  <textarea
                    rows={4}
                    value={draftAnswer}
                    onChange={(e) => setDraftAnswer(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                        handleSubmitAnswer(e);
                      }
                    }}
                    disabled={evaluating}
                    placeholder="Speak with the microphone or type your technical explanation here... (Ctrl/Cmd + Enter to submit)"
                    className="w-full rounded-xl border border-slate-300 bg-white p-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20 disabled:bg-slate-50"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={handleSkip}
                      disabled={evaluating || wsStatus !== "connected"}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <SkipForward className="h-3.5 w-3.5" />
                      <span>Skip Question</span>
                    </button>

                    <button
                      type="submit"
                      disabled={
                        evaluating ||
                        wsStatus !== "connected" ||
                        (!draftAnswer.trim() && !interimText.trim())
                      }
                      className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-5 py-2 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50 transition-colors"
                    >
                      {evaluating ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          <span>Evaluating...</span>
                        </>
                      ) : (
                        <>
                          <Send className="h-3.5 w-3.5" />
                          <span>Submit Answer</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </section>
            </>
          )}

          {/* Collapsible Live Transcript Drawer */}
          <section className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
            <button
              type="button"
              onClick={() => setTranscriptOpen((prev) => !prev)}
              className="w-full px-5 py-3.5 flex items-center justify-between text-sm font-semibold text-slate-900 hover:bg-slate-50 transition-colors"
            >
              <span>Live Transcript ({transcript.length} messages)</span>
              {transcriptOpen ? (
                <ChevronUp className="h-4 w-4 text-slate-400" />
              ) : (
                <ChevronDown className="h-4 w-4 text-slate-400" />
              )}
            </button>

            {transcriptOpen && (
              <div className="px-5 pb-5 pt-2 border-t border-slate-100 space-y-3 max-h-96 overflow-y-auto">
                {transcript.map((turn, idx) => {
                  const isInterviewer = turn.role === "interviewer";
                  return (
                    <div
                      key={idx}
                      className={`p-3.5 rounded-xl text-sm ${
                        isInterviewer
                          ? "bg-slate-50 border border-slate-200/80"
                          : "bg-teal-50/70 border border-teal-200/70"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-xs font-semibold text-slate-700">
                          {isInterviewer ? "GitViva Interviewer" : "You"}
                        </span>
                        {typeof turn.score === "number" && (
                          <span className="text-[11px] font-bold text-teal-700 bg-white px-2 py-0.5 rounded-full border border-teal-200">
                            {turn.score}/10
                          </span>
                        )}
                      </div>
                      <p className="text-slate-800 leading-relaxed whitespace-pre-wrap">
                        {turn.text}
                      </p>
                      {turn.feedback && (
                        <p className="text-xs text-slate-600 mt-2 pt-2 border-t border-teal-200/50">
                          {turn.feedback}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Contextual Code / Commit Diff Panel */}
        <div className="lg:col-span-5">
          <CodeContextPanel repo={repo} currentQuestion={currentQuestion} />
        </div>
      </div>
    </div>
  );
}
