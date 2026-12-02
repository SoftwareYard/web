"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Loader2, Plus, Settings2 } from "lucide-react";
import { cmsApi } from "@/lib/cms-api";

const assetSchema = z.object({
  name: z.string().trim().min(1, "Name is required"),
  storeId: z.string().min(1, "Store is required"),
  assetTypeId: z.string().min(1, "Asset type is required"),
  purchaseDate: z.string().min(1, "Purchase date is required"),
  amount: z.coerce.number().positive("Amount must be positive"),
  serialNumber: z.string().min(1, "Serial number is required"),
  yearOfManufacture: z.coerce
    .number()
    .int()
    .min(1900)
    .max(new Date().getFullYear(), "Year cannot be in the future"),
  currentHolderId: z.string().optional(),
  specs: z.record(z.string(), z.string()).default({}),
});

export type AssetFormValues = z.infer<typeof assetSchema>;

interface AssetData {
  id: string;
  name?: string | null;
  storeId: string;
  assetTypeId: string;
  purchaseDate: string;
  amount: number;
  serialNumber: string;
  yearOfManufacture: number;
  specs?: Record<string, unknown> | null;
  currentHolderId: string | null;
}

interface AssetType {
  id: string;
  type: string;
  fields: string[];
}

// "RAM, CPU, Screen (inches)" -> ["RAM", "CPU", "Screen (inches)"]
const parseFieldList = (text: string) =>
  Array.from(new Set(text.split(",").map((f) => f.trim()).filter(Boolean)));

const toSpecs = (raw: AssetData["specs"]): Record<string, string> =>
  Object.fromEntries(
    Object.entries(raw ?? {}).map(([k, v]) => [k, v == null ? "" : String(v)])
  );

interface TeamMember {
  id: string;
  name: string;
}

interface Store {
  id: string;
  title: string;
}

interface AssetFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: AssetFormValues) => Promise<void>;
  defaultValues?: AssetData | null;
  allowedTypes?: string[];
}

export function AssetForm({
  open,
  onOpenChange,
  onSubmit,
  defaultValues,
  allowedTypes,
}: AssetFormProps) {
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [assetTypes, setAssetTypes] = useState<AssetType[]>([]);
  const [newTypeInput, setNewTypeInput] = useState("");
  const [newTypeFields, setNewTypeFields] = useState("");
  const [addingType, setAddingType] = useState(false);
  const [editingFields, setEditingFields] = useState(false);
  const [fieldsInput, setFieldsInput] = useState("");

  const loadAssetTypes = () =>
    cmsApi<AssetType[]>("/api/asset-types").then(setAssetTypes).catch(() => {});

  useEffect(() => {
    if (open) {
      cmsApi<TeamMember[]>("/api/team").then(setMembers).catch(() => {});
      cmsApi<Store[]>("/api/stores").then(setStores).catch(() => {});
      loadAssetTypes();
    }
  }, [open]);

  const handleAddType = async () => {
    if (!newTypeInput.trim()) return;
    try {
      const created = await cmsApi<AssetType>("/api/asset-types", {
        method: "POST",
        body: JSON.stringify({
          type: newTypeInput.trim(),
          fields: parseFieldList(newTypeFields),
        }),
      });
      await loadAssetTypes();
      form.setValue("assetTypeId", created.id);
      setNewTypeInput("");
      setNewTypeFields("");
      setAddingType(false);
    } catch {
      // type already exists or other error
    }
  };

  const handleSaveFields = async () => {
    if (!selectedType) return;
    try {
      await cmsApi<AssetType>(`/api/asset-types/${selectedType.id}`, {
        method: "PUT",
        body: JSON.stringify({ fields: parseFieldList(fieldsInput) }),
      });
      await loadAssetTypes();
      setEditingFields(false);
    } catch {
      // keep the editor open so the input is not lost
    }
  };

  const form = useForm<AssetFormValues>({
    resolver: zodResolver(assetSchema),
    defaultValues: defaultValues
      ? {
          name: defaultValues.name ?? "",
          storeId: defaultValues.storeId,
          assetTypeId: defaultValues.assetTypeId,
          purchaseDate: defaultValues.purchaseDate.split("T")[0],
          amount: defaultValues.amount,
          serialNumber: defaultValues.serialNumber,
          yearOfManufacture: defaultValues.yearOfManufacture,
          currentHolderId: defaultValues.currentHolderId ?? "",
          specs: toSpecs(defaultValues.specs),
        }
      : {
          name: "",
          storeId: "",
          assetTypeId: "",
          purchaseDate: new Date().toISOString().split("T")[0],
          amount: 0,
          serialNumber: "",
          yearOfManufacture: new Date().getFullYear(),
          currentHolderId: "",
          specs: {},
        },
  });

  useEffect(() => {
    if (open) {
      form.reset(
        defaultValues
          ? {
              name: defaultValues.name ?? "",
          storeId: defaultValues.storeId,
              assetTypeId: defaultValues.assetTypeId,
              purchaseDate: defaultValues.purchaseDate.split("T")[0],
              amount: defaultValues.amount,
              serialNumber: defaultValues.serialNumber,
              yearOfManufacture: defaultValues.yearOfManufacture,
              currentHolderId: defaultValues.currentHolderId ?? "",
              specs: toSpecs(defaultValues.specs),
            }
          : {
              name: "",
          storeId: "",
              assetTypeId: "",
              purchaseDate: new Date().toISOString().split("T")[0],
              amount: 0,
              serialNumber: "",
              yearOfManufacture: new Date().getFullYear(),
              currentHolderId: "",
              specs: {},
            }
      );
      setAddingType(false);
      setNewTypeInput("");
      setNewTypeFields("");
      setEditingFields(false);
    }
  }, [open, defaultValues, form]);

  const selectedTypeId = form.watch("assetTypeId");
  const selectedType = assetTypes.find((t) => t.id === selectedTypeId);
  const specFields = selectedType?.fields ?? [];
  const specs = form.watch("specs");

  const handleSubmit = async (values: AssetFormValues) => {
    // Only keep values for the selected type's fields
    const specs = Object.fromEntries(
      specFields.map((f) => [f, values.specs?.[f]?.trim() ?? ""]).filter(([, v]) => v)
    );
    await onSubmit({ ...values, specs });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {defaultValues ? "Edit Asset" : "New Asset"}
          </DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(handleSubmit)}
            className="space-y-4"
          >
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Name</FormLabel>
                  <FormControl>
                    <Input placeholder="e.g. MacBook Pro 14 M3" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="storeId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Store</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value ?? ""}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Select store" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {stores.map((s) => (
                          <SelectItem key={s.id} value={s.id}>
                            {s.title}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="serialNumber"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Serial Number</FormLabel>
                    <FormControl>
                      <Input placeholder="SN-XXXXXXXX" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="assetTypeId"
              render={({ field }) => (
                <FormItem>
                  <div className="flex items-center justify-between">
                    <FormLabel>Asset Type</FormLabel>
                    {!addingType && !allowedTypes && (
                      <button
                        type="button"
                        onClick={() => setAddingType(true)}
                        className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                      >
                        <Plus className="w-3 h-3" /> Add type
                      </button>
                    )}
                  </div>
                  {addingType ? (
                    <div className="space-y-2">
                      <Input
                        placeholder="New type name"
                        value={newTypeInput}
                        onChange={(e) => setNewTypeInput(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), handleAddType())}
                        autoFocus
                      />
                      <Input
                        placeholder="Spec fields, comma-separated (e.g. RAM, CPU, Screen (inches))"
                        value={newTypeFields}
                        onChange={(e) => setNewTypeFields(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), handleAddType())}
                      />
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => { setAddingType(false); setNewTypeInput(""); setNewTypeFields(""); }}
                        >
                          Cancel
                        </Button>
                        <Button type="button" size="sm" onClick={handleAddType}>
                          Save
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <Select onValueChange={field.onChange} value={field.value ?? ""}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Select type" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {assetTypes
                          .filter((t) => !allowedTypes || allowedTypes.includes(t.type))
                          .map((t) => (
                            <SelectItem key={t.id} value={t.id}>
                              {t.type}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  )}
                  <FormMessage />
                </FormItem>
              )}
            />

            {selectedType && !addingType && (
              <div className="space-y-3 rounded-md border p-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">{selectedType.type} specs</span>
                  {!editingFields && !allowedTypes && (
                    <button
                      type="button"
                      onClick={() => {
                        setFieldsInput(selectedType.fields.join(", "));
                        setEditingFields(true);
                      }}
                      className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                    >
                      <Settings2 className="w-3 h-3" /> Edit fields
                    </button>
                  )}
                </div>
                {editingFields ? (
                  <div className="space-y-2">
                    <Input
                      placeholder="Comma-separated, e.g. RAM, CPU, Screen (inches)"
                      value={fieldsInput}
                      onChange={(e) => setFieldsInput(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), handleSaveFields())}
                      autoFocus
                    />
                    <p className="text-xs text-muted-foreground">
                      Applies to every {selectedType.type} asset.
                    </p>
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setEditingFields(false)}
                      >
                        Cancel
                      </Button>
                      <Button type="button" size="sm" onClick={handleSaveFields}>
                        Save fields
                      </Button>
                    </div>
                  </div>
                ) : specFields.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No spec fields for this type yet.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-4">
                    {specFields.map((fieldName, i) => (
                      <div key={fieldName} className="space-y-2">
                        <Label htmlFor={`spec-${i}`}>{fieldName}</Label>
                        <Input
                          id={`spec-${i}`}
                          value={specs?.[fieldName] ?? ""}
                          onChange={(e) =>
                            form.setValue("specs", {
                              ...form.getValues("specs"),
                              [fieldName]: e.target.value,
                            })
                          }
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="amount"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Amount (MKD)</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="0.00"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="yearOfManufacture"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Year of Manufacture</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        min="1900"
                        max={new Date().getFullYear()}
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="purchaseDate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Purchase Date</FormLabel>
                  <FormControl>
                    <Input type="date" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="currentHolderId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Current Holder</FormLabel>
                  <Select
                    onValueChange={(v) => field.onChange(v === "none" ? "" : v)}
                    value={field.value || "none"}
                  >
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Unassigned" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="none">Unassigned</SelectItem>
                      {members.map((m) => (
                        <SelectItem key={m.id} value={m.id}>
                          {m.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : defaultValues ? (
                  "Save Changes"
                ) : (
                  "Create"
                )}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
