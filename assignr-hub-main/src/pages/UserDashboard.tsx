import React, { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Calendar, momentLocalizer } from 'react-big-calendar';
import moment from 'moment';
import { useToast } from '@/hooks/use-toast';
import { CalendarDays, CheckCircle, Clock, Upload } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import 'react-big-calendar/lib/css/react-big-calendar.css';

const localizer = momentLocalizer(moment);

interface Task {
  id: string;
  task_name: string;
  assigned_to: string;
  assigned_by: string;
  deadline: string;
  is_finished: boolean;
  evidence_text: string | null;
  evidence_files: string[] | null;
  is_admin_seen: boolean;
  admin_remark: string | null;
}

const UserDashboard = () => {
  const { profile, signOut } = useAuth();
  const { toast } = useToast();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [evidenceText, setEvidenceText] = useState('');
  const [evidenceFiles, setEvidenceFiles] = useState<FileList | null>(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (profile?.user_id) {
      fetchTasks();
      subscribeToTaskUpdates();
    }
  }, [profile]);

  const fetchTasks = async () => {
    const { data, error } = await supabase
      .from('tasks')
      .select('*')
      .eq('assigned_to', profile?.user_id);

    if (error) {
      toast({ title: "Error fetching tasks", description: error.message, variant: "destructive" });
    } else {
      setTasks(data || []);
    }
  };

  const subscribeToTaskUpdates = () => {
    const channel = supabase
      .channel('user-task-updates')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'tasks',
          filter: `assigned_to=eq.${profile?.user_id}`
        },
        () => {
          fetchTasks();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  };

  const uploadFiles = async (files: FileList): Promise<string[]> => {
    const uploadPromises = Array.from(files).map(async (file) => {
      const fileExt = file.name.split('.').pop();
      const fileName = `${profile?.user_id}/${Date.now()}_${Math.random().toString(36).substr(2, 9)}.${fileExt}`;
      
      const { error } = await supabase.storage
        .from('task-evidence')
        .upload(fileName, file);

      if (error) throw error;
      return fileName;
    });

    return Promise.all(uploadPromises);
  };

  const handleTaskCompletion = async (taskId: string) => {
    if (!evidenceText.trim() && (!evidenceFiles || evidenceFiles.length === 0)) {
      toast({ 
        title: "Error", 
        description: "Please provide evidence (text or files) before completing the task.",
        variant: "destructive"
      });
      return;
    }

    setUploading(true);
    try {
      let uploadedFiles: string[] = [];
      
      if (evidenceFiles && evidenceFiles.length > 0) {
        uploadedFiles = await uploadFiles(evidenceFiles);
      }

      const { error } = await supabase
        .from('tasks')
        .update({
          is_finished: true,
          evidence_text: evidenceText.trim() || null,
          evidence_files: uploadedFiles.length > 0 ? uploadedFiles : null
        })
        .eq('id', taskId);

      if (error) throw error;

      toast({ title: "Success", description: "Task completed successfully!" });
      setEvidenceText('');
      setEvidenceFiles(null);
      setSelectedTask(null);
      fetchTasks();
    } catch (error: any) {
      toast({ 
        title: "Error completing task", 
        description: error.message, 
        variant: "destructive" 
      });
    } finally {
      setUploading(false);
    }
  };

  const calendarEvents = tasks.map(task => ({
    id: task.id,
    title: task.task_name,
    start: new Date(task.deadline),
    end: new Date(task.deadline),
    resource: task
  }));

  const eventStyleGetter = (event: any) => {
    const task = event.resource;
    let backgroundColor = '#3174ad';
    
    if (task.is_finished && task.is_admin_seen) {
      backgroundColor = '#10b981'; // green for completed and approved
    } else if (task.is_finished) {
      backgroundColor = '#f59e0b'; // yellow for completed but not approved
    } else if (new Date(task.deadline) < new Date()) {
      backgroundColor = '#ef4444'; // red for overdue
    }

    return {
      style: {
        backgroundColor,
        borderRadius: '5px',
        opacity: 0.8,
        color: 'white',
        border: '0px',
        display: 'block'
      }
    };
  };

  const formatFileUrl = (filePath: string) => {
    return supabase.storage.from('task-evidence').getPublicUrl(filePath).data.publicUrl;
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="container mx-auto px-4 py-4 flex justify-between items-center">
          <h1 className="text-2xl font-bold">User Dashboard</h1>
          <div className="flex items-center gap-4">
            <span className="text-sm text-muted-foreground">Welcome, {profile?.username}</span>
            <Button variant="outline" onClick={signOut}>Sign Out</Button>
          </div>
        </div>
      </header>

      <div className="container mx-auto px-4 py-8">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Tasks</CardTitle>
              <CalendarDays className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{tasks.length}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Pending</CardTitle>
              <Clock className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {tasks.filter(task => !task.is_finished).length}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Completed</CardTitle>
              <Upload className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {tasks.filter(task => task.is_finished && !task.is_admin_seen).length}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Approved</CardTitle>
              <CheckCircle className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {tasks.filter(task => task.is_finished && task.is_admin_seen).length}
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <Card>
            <CardHeader>
              <CardTitle>Task Calendar</CardTitle>
              <CardDescription>View all your assigned tasks on the calendar</CardDescription>
            </CardHeader>
            <CardContent>
              <div style={{ height: '400px' }}>
                <Calendar
                  localizer={localizer}
                  events={calendarEvents}
                  startAccessor="start"
                  endAccessor="end"
                  eventPropGetter={eventStyleGetter}
                  onSelectEvent={(event) => setSelectedTask(event.resource)}
                  views={['month', 'week', 'day']}
                  defaultView="month"
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Task List</CardTitle>
              <CardDescription>All your assigned tasks</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4 max-h-96 overflow-y-auto">
                {tasks.map((task) => (
                  <Card key={task.id} className="p-4">
                    <div className="flex justify-between items-start mb-2">
                      <h3 className="font-medium">{task.task_name}</h3>
                      <div className="flex gap-2">
                        {task.is_finished && task.is_admin_seen && (
                          <Badge className="bg-green-500">Approved</Badge>
                        )}
                        {task.is_finished && !task.is_admin_seen && (
                          <Badge className="bg-yellow-500">Under Review</Badge>
                        )}
                        {!task.is_finished && (
                          <Badge variant="secondary">Pending</Badge>
                        )}
                      </div>
                    </div>
                    <p className="text-sm text-muted-foreground mb-3">
                      Deadline: {new Date(task.deadline).toLocaleDateString()}
                    </p>
                    
                    {task.admin_remark && (
                      <div className="mb-3">
                        <p className="text-xs font-medium text-muted-foreground mb-1">Admin Remark:</p>
                        <p className="text-sm bg-muted p-2 rounded">{task.admin_remark}</p>
                      </div>
                    )}

                    {!task.is_finished ? (
                      <Dialog>
                        <DialogTrigger asChild>
                          <Button 
                            size="sm" 
                            onClick={() => {
                              setSelectedTask(task);
                              setEvidenceText(task.evidence_text || '');
                            }}
                          >
                            Complete Task
                          </Button>
                        </DialogTrigger>
                        <DialogContent className="max-w-2xl">
                          <DialogHeader>
                            <DialogTitle>Complete Task: {task.task_name}</DialogTitle>
                            <DialogDescription>
                              Provide evidence for task completion
                            </DialogDescription>
                          </DialogHeader>
                          <div className="space-y-4">
                            <div>
                              <Label htmlFor="evidence-text">Evidence Description</Label>
                              <Textarea
                                id="evidence-text"
                                value={evidenceText}
                                onChange={(e) => setEvidenceText(e.target.value)}
                                placeholder="Describe how you completed the task..."
                                className="mt-2"
                              />
                            </div>
                            <div>
                              <Label htmlFor="evidence-files">Upload Evidence Files</Label>
                              <Input
                                id="evidence-files"
                                type="file"
                                multiple
                                accept="image/*,video/*,.pdf,.doc,.docx"
                                onChange={(e) => setEvidenceFiles(e.target.files)}
                                className="mt-2"
                              />
                              <p className="text-xs text-muted-foreground mt-1">
                                Supported: Images, Videos, PDF, Word documents
                              </p>
                            </div>
                            <div className="flex gap-2">
                              <Button 
                                onClick={() => handleTaskCompletion(task.id)}
                                disabled={uploading}
                                className="flex-1"
                              >
                                {uploading ? 'Uploading...' : 'Complete Task'}
                              </Button>
                            </div>
                          </div>
                        </DialogContent>
                      </Dialog>
                    ) : (
                      <div className="space-y-2">
                        {task.evidence_text && (
                          <div>
                            <p className="text-xs font-medium text-muted-foreground">Evidence:</p>
                            <p className="text-sm bg-muted p-2 rounded">{task.evidence_text}</p>
                          </div>
                        )}
                        {task.evidence_files && task.evidence_files.length > 0 && (
                          <div>
                            <p className="text-xs font-medium text-muted-foreground">Files:</p>
                            <div className="flex gap-2 flex-wrap">
                              {task.evidence_files.map((file, index) => (
                                <a
                                  key={index}
                                  href={formatFileUrl(file)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-xs text-primary hover:underline"
                                >
                                  File {index + 1}
                                </a>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </Card>
                ))}
                {tasks.length === 0 && (
                  <p className="text-center text-muted-foreground py-8">
                    No tasks assigned yet.
                  </p>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
};

export default UserDashboard;