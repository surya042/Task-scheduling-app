import React, { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { CalendarDays, Users, ClipboardList } from 'lucide-react';

interface User {
  id: string;
  user_id: string;
  username: string;
  role: string;
}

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
  profiles: {
    username: string;
  };
}

const AdminDashboard = () => {
  const { profile, signOut } = useAuth();
  const { toast } = useToast();
  const [users, setUsers] = useState<User[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [taskName, setTaskName] = useState('');
  const [selectedUser, setSelectedUser] = useState('');
  const [deadline, setDeadline] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (profile?.admin_unique_number) {
      fetchUsers();
      fetchTasks();
      subscribeToTaskUpdates();
    }
  }, [profile]);

  const fetchUsers = async () => {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('admin_unique_number', profile?.admin_unique_number)
      .eq('role', 'user');

    if (error) {
      toast({ title: "Error fetching users", description: error.message, variant: "destructive" });
    } else {
      setUsers(data || []);
    }
  };

  const fetchTasks = async () => {
    const { data, error } = await supabase
      .from('tasks')
      .select(`
        *,
        profiles!tasks_assigned_to_fkey (username)
      `)
      .eq('assigned_by', profile?.user_id);

    if (error) {
      toast({ title: "Error fetching tasks", description: error.message, variant: "destructive" });
    } else {
      setTasks(data || []);
    }
  };

  const subscribeToTaskUpdates = () => {
    const channel = supabase
      .channel('admin-task-updates')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'tasks',
          filter: `assigned_by=eq.${profile?.user_id}`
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

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser || !taskName || !deadline) {
      toast({ title: "Error", description: "Please fill in all fields", variant: "destructive" });
      return;
    }

    setLoading(true);
    const { error } = await supabase
      .from('tasks')
      .insert({
        task_name: taskName,
        assigned_to: selectedUser,
        assigned_by: profile?.user_id,
        deadline: deadline
      });

    if (error) {
      toast({ title: "Error creating task", description: error.message, variant: "destructive" });
    } else {
      toast({ title: "Success", description: "Task created successfully!" });
      setTaskName('');
      setSelectedUser('');
      setDeadline('');
      fetchTasks();
    }
    setLoading(false);
  };

  const handleUpdateTask = async (taskId: string, updates: any) => {
    const { error } = await supabase
      .from('tasks')
      .update(updates)
      .eq('id', taskId);

    if (error) {
      toast({ title: "Error updating task", description: error.message, variant: "destructive" });
    } else {
      toast({ title: "Success", description: "Task updated successfully!" });
      fetchTasks();
    }
  };

  const formatFileUrl = (filePath: string) => {
    return supabase.storage.from('task-evidence').getPublicUrl(filePath).data.publicUrl;
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="container mx-auto px-4 py-4 flex justify-between items-center">
          <h1 className="text-2xl font-bold">Admin Dashboard</h1>
          <div className="flex items-center gap-4">
            <span className="text-sm text-muted-foreground">
              Welcome, {profile?.username} | Admin ID: {profile?.admin_unique_number}
            </span>
            <Button variant="outline" onClick={signOut}>Sign Out</Button>
          </div>
        </div>
      </header>

      <div className="container mx-auto px-4 py-8">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Users</CardTitle>
              <Users className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{users.length}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Tasks</CardTitle>
              <ClipboardList className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{tasks.length}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Completed Tasks</CardTitle>
              <CalendarDays className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {tasks.filter(task => task.is_finished && task.is_admin_seen).length}
              </div>
            </CardContent>
          </Card>
        </div>

        <Tabs defaultValue="users" className="space-y-6">
          <TabsList>
            <TabsTrigger value="users">Users</TabsTrigger>
            <TabsTrigger value="create-task">Create Task</TabsTrigger>
            <TabsTrigger value="review-tasks">Review Tasks</TabsTrigger>
          </TabsList>

          <TabsContent value="users">
            <Card>
              <CardHeader>
                <CardTitle>Registered Users</CardTitle>
                <CardDescription>Users linked to your admin account</CardDescription>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Username</TableHead>
                      <TableHead>Role</TableHead>
                      <TableHead>Tasks Assigned</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {users.map((user) => (
                      <TableRow key={user.id}>
                        <TableCell>{user.username}</TableCell>
                        <TableCell>
                          <Badge variant="secondary">{user.role}</Badge>
                        </TableCell>
                        <TableCell>
                          {tasks.filter(task => task.assigned_to === user.user_id).length}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="create-task">
            <Card>
              <CardHeader>
                <CardTitle>Create New Task</CardTitle>
                <CardDescription>Assign a new task to one of your users</CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleCreateTask} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="task-name">Task Name</Label>
                    <Input
                      id="task-name"
                      value={taskName}
                      onChange={(e) => setTaskName(e.target.value)}
                      placeholder="Enter task name"
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="user-select">Assign to User</Label>
                    <Select value={selectedUser} onValueChange={setSelectedUser} required>
                      <SelectTrigger>
                        <SelectValue placeholder="Select a user" />
                      </SelectTrigger>
                      <SelectContent>
                        {users.map((user) => (
                          <SelectItem key={user.user_id} value={user.user_id}>
                            {user.username}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="deadline">Deadline</Label>
                    <Input
                      id="deadline"
                      type="date"
                      value={deadline}
                      onChange={(e) => setDeadline(e.target.value)}
                      required
                    />
                  </div>
                  <Button type="submit" disabled={loading}>
                    {loading ? 'Creating...' : 'Schedule Task'}
                  </Button>
                </form>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="review-tasks">
            <Card>
              <CardHeader>
                <CardTitle>Task Review</CardTitle>
                <CardDescription>Review and approve completed tasks</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {tasks.map((task) => (
                    <Card key={task.id} className={task.is_finished && !task.is_admin_seen ? 'border-primary' : ''}>
                      <CardHeader>
                        <div className="flex justify-between items-start">
                          <div>
                            <CardTitle className="text-lg">{task.task_name}</CardTitle>
                            <CardDescription>
                              Assigned to: {task.profiles.username} | 
                              Deadline: {new Date(task.deadline).toLocaleDateString()}
                            </CardDescription>
                          </div>
                          <div className="flex gap-2">
                            <Badge variant={task.is_finished ? 'default' : 'secondary'}>
                              {task.is_finished ? 'Completed' : 'Pending'}
                            </Badge>
                            {task.is_admin_seen && (
                              <Badge variant="outline">Approved</Badge>
                            )}
                          </div>
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-4">
                        {task.evidence_text && (
                          <div>
                            <h4 className="font-medium mb-2">Evidence Description:</h4>
                            <p className="text-sm text-muted-foreground bg-muted p-3 rounded">
                              {task.evidence_text}
                            </p>
                          </div>
                        )}
                        
                        {task.evidence_files && task.evidence_files.length > 0 && (
                          <div>
                            <h4 className="font-medium mb-2">Evidence Files:</h4>
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                              {task.evidence_files.map((file, index) => (
                                <a
                                  key={index}
                                  href={formatFileUrl(file)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-primary hover:underline text-sm"
                                >
                                  View File {index + 1}
                                </a>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="space-y-2">
                          <Label htmlFor={`remark-${task.id}`}>Admin Remark</Label>
                          <Textarea
                            id={`remark-${task.id}`}
                            value={task.admin_remark || ''}
                            onChange={(e) => {
                              const updatedTasks = tasks.map(t => 
                                t.id === task.id ? { ...t, admin_remark: e.target.value } : t
                              );
                              setTasks(updatedTasks);
                            }}
                            placeholder="Add your remarks here..."
                          />
                        </div>

                        <div className="flex items-center space-x-2">
                          <Checkbox
                            id={`complete-${task.id}`}
                            checked={task.is_admin_seen}
                            onCheckedChange={(checked) => {
                              handleUpdateTask(task.id, { 
                                is_admin_seen: checked,
                                admin_remark: task.admin_remark 
                              });
                            }}
                          />
                          <Label htmlFor={`complete-${task.id}`} className="text-sm">
                            Mark as reviewed and complete
                          </Label>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                  {tasks.length === 0 && (
                    <p className="text-center text-muted-foreground py-8">
                      No tasks found. Create your first task!
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
};

export default AdminDashboard;