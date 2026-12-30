<?php

namespace LibreNMS\Plugins\WeathermapNG\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use LibreNMS\Plugins\WeathermapNG\Services\SavedMapView;

class SaveViewRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user() !== null;
    }

    public function rules(): array
    {
        return [
            'name' => 'required|string|max:40',
            'search' => 'nullable|string|max:100',
            'tag' => 'nullable|string|max:50|regex:/^[a-z0-9_-]+$/',
            'favorites' => 'required|boolean',
            'sort' => ['required', 'string', Rule::in(SavedMapView::SORTS)],
        ];
    }

    public function savedView(): SavedMapView
    {
        $data = $this->validated();

        return new SavedMapView(
            trim($data['name']),
            trim($data['search'] ?? ''),
            $data['tag'] ?? '',
            (bool) $data['favorites'],
            $data['sort']
        );
    }
}
