<?php

namespace LibreNMS\Plugins\WeathermapNG\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use LibreNMS\Plugins\WeathermapNG\Http\Requests\SaveViewRequest;
use LibreNMS\Plugins\WeathermapNG\Services\SavedMapView;

class SavedViewController extends Controller
{
    private const PREFIX = 'wmng.view.';
    private const LIMIT = 20;

    public function index(Request $request): JsonResponse
    {
        return response()->json(['views' => $this->views($request->user())])
            ->header('Cache-Control', 'private, no-store');
    }

    public function store(SaveViewRequest $request): JsonResponse
    {
        $view = $request->savedView();
        $value = $view->encode();
        if ($value === null) {
            throw ValidationException::withMessages(['name' => 'Shorten the view name or search to fit a LibreNMS preference.']);
        }

        $user = $request->user();
        $id = bin2hex(random_bytes(8));
        DB::transaction(function () use ($user, $id, $view, $value) {
            // Serialize concurrent saves, including the first save for this account.
            User::whereKey($user->getKey())->lockForUpdate()->firstOrFail();
            $existing = $this->views($user);
            if (count($existing) >= self::LIMIT) {
                throw ValidationException::withMessages(['name' => 'Delete a saved view first. You can keep up to 20.']);
            }
            foreach ($existing as $item) {
                if (mb_strtolower($item['name']) === mb_strtolower($view->name)) {
                    throw ValidationException::withMessages(['name' => 'You already have a view with this name.']);
                }
            }
            $user->preferences()->create(['pref' => self::PREFIX . $id, 'value' => $value]);
        });

        return response()->json(['view' => ['id' => $id] + (array) $view], 201);
    }

    public function destroy(Request $request, string $id): JsonResponse
    {
        $deleted = $request->user()->preferences()->where('pref', self::PREFIX . $id)->delete();
        abort_unless($deleted, 404);

        return response()->json(['success' => true]);
    }

    private function views(User $user): array
    {
        $rows = $user->preferences()->where('pref', 'like', self::PREFIX . '%')->get(['pref', 'value']);
        $views = [];
        foreach ($rows as $row) {
            $id = substr($row->pref, strlen(self::PREFIX));
            $view = SavedMapView::decode($row->value);
            if ($view && preg_match('/^[0-9a-f]{16}$/D', $id)) {
                $views[] = ['id' => $id] + (array) $view;
            }
        }

        return $views;
    }
}
